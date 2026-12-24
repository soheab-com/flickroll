import { expect, test } from '@playwright/test';
import { touch } from './touch.js';

test.beforeEach(async ({ page }) => {
  await page.goto('/examples/?menu');
  await page.getByText('Album 2', { exact: true }).tap();
});

test('holding a picture opens its menu, and the finger can slide on to a choice', async ({ page }) => {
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

  // In one go: hold, slide to the choice, let go. To the right too, where it could be taken for going back.
  await page.evaluate(() => {
    document.title = '';
  });
  const from = await at(3);
  await finger.down(from);
  await page.waitForTimeout(650);
  const choice = (await page.getByRole('menuitem', { name: 'Say 1' }).boundingBox())!;
  const to = [choice.x + choice.width - 20, choice.y + choice.height / 2] as const;
  await finger.move([from], [to], 12);
  await expect(page.locator('.sbx-aimed')).toHaveCount(1);
  await finger.up();
  await expect(page).toHaveTitle('p4');
  await expect(page.locator('.sbx-menu.sbx-shown')).toHaveCount(0);

  // Letting go next to the menu closes it, and chooses nothing.
  await page.waitForTimeout(500);
  await finger.down(from);
  await page.waitForTimeout(650);
  await finger.move([from], [[380, 800]], 8);
  await finger.up();
  await expect(page.locator('.sbx-menu.sbx-shown')).toHaveCount(0);
  await expect(page.locator('.sbx-lifted, .sbx-lifting')).toHaveCount(0);
  await expect(page).toHaveTitle('p4');
  await expect(page.locator('.sbx-grid')).toHaveCount(1);
});

test('holding in the viewer opens the menu, swiping still works', async ({ page }) => {
  await page.locator('.sbx-tile').nth(2).tap();
  await page.waitForTimeout(700);
  const finger = await touch(page);
  await finger.down([200, 400]);
  await page.waitForTimeout(700);
  const choice = (await page.getByRole('menuitem', { name: 'Say this' }).boundingBox())!;
  await finger.move([[200, 400]], [[choice.x + 40, choice.y + choice.height / 2]]);
  await finger.up();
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
