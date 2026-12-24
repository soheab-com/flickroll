import { expect, test } from '@playwright/test';
import { touch } from './touch.js';

test.beforeEach(async ({ page }) => {
  await page.goto('/examples/?menu');
  await page.getByText('Album 2', { exact: true }).tap();
});

test('holding a picture opens its menu, moving on selects instead', async ({ page }) => {
  const finger = await touch(page);
  const at = async (index: number) => {
    const box = (await page.locator(`.sbx-tile[data-index="${index}"]`).boundingBox())!;
    return [box.x + box.width / 2, box.y + box.height / 2] as const;
  };
  await finger.down(await at(4));
  await page.waitForTimeout(520);
  await expect(page.locator('.sbx-lifted')).toHaveCount(1);
  const lifted = (await page.locator('.sbx-lifted').boundingBox())!;
  expect(Math.abs(lifted.x + lifted.width / 2 - 195)).toBeLessThan(3);
  await finger.up();
  await page.waitForTimeout(300);
  await expect(page.locator('.sbx-viewer')).toHaveCount(0);
  await page.getByRole('menuitem', { name: 'Say 1' }).tap();
  await expect(page).toHaveTitle('p5');
  await expect(page.locator('.sbx-lifted, .sbx-lifting')).toHaveCount(0);

  await finger.down(await at(3));
  await page.waitForTimeout(520);
  await finger.move([await at(3)], [await at(8)], 14);
  await finger.up();
  await expect(page.locator('.sbx-tile[aria-pressed=true]')).toHaveCount(6);
  await expect(page.locator('.sbx-menu.sbx-shown')).toHaveCount(0);
  // Moving to the right while selecting isn't going back.
  await page.waitForTimeout(700);
  await expect(page.locator('.sbx-grid')).toHaveCount(1);
});

test('holding in the viewer opens the menu, swiping still works', async ({ page }) => {
  await page.locator('.sbx-tile').nth(2).tap();
  await page.waitForTimeout(700);
  const finger = await touch(page);
  await finger.down([200, 400]);
  await page.waitForTimeout(520);
  await finger.up();
  await page.waitForTimeout(300);
  await page.getByRole('menuitem', { name: 'Say this' }).tap();
  await expect(page).toHaveTitle('p3');
  await page.waitForTimeout(500);
  await finger.swipe([330, 400], [70, 400]);
  await expect(page.locator('.sbx-title span')).toHaveText('4 of 240');
});

test('a favourite fills its heart, also in the grid', async ({ page }) => {
  await page.locator('.sbx-tile').nth(2).tap();
  await page.waitForTimeout(700);
  const heart = page.getByRole('button', { name: 'Favourite' });
  await expect(heart).toHaveAttribute('aria-pressed', 'false');
  await heart.tap();
  await expect(heart).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('ArrowRight');
  await expect(heart).toHaveAttribute('aria-pressed', 'false');
  await page.waitForTimeout(500);
  await page.keyboard.press('f');
  await expect(heart).toHaveAttribute('aria-pressed', 'true');
  await page.locator('.sbx-close').tap();
  await expect(page.locator('.sbx-viewer')).toHaveCount(0);
  await expect(page.locator('.sbx-tile .loved')).toHaveCount(2);
});
