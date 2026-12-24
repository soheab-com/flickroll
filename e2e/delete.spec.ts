import { expect, type Page, test } from '@playwright/test';

const start = async (page: Page, count: number, index: number) => {
  await page.goto(`/examples/?n=${count}`);
  await page.getByText('Album 2', { exact: true }).tap();
  await page.locator(`.flk-tile[data-index="${index}"]`).tap();
  await page.waitForTimeout(700);
};
const shown = (page: Page) => page.locator('.flk-current img').getAttribute('alt');
const press = async (page: Page, answer: 'Delete picture' | 'Cancel') => {
  await page.getByRole('button', { name: 'Delete' }).tap();
  await page.waitForTimeout(350);
  await page.getByRole('menuitem', { name: answer }).tap();
};

test('asks first, then goes to the next picture', async ({ page }) => {
  await start(page, 5, 1);
  await press(page, 'Cancel');
  await page.waitForTimeout(500);
  expect(await shown(page)).toBe('Picture 2');
  await page.getByRole('button', { name: 'Delete' }).tap();
  await page.waitForTimeout(350);
  await page.touchscreen.tap(60, 200);
  await page.waitForTimeout(500);
  expect(await shown(page)).toBe('Picture 2');

  await press(page, 'Delete picture');
  await expect(page.locator('.flk-tossed')).toHaveCount(1);
  await expect(page.locator('.flk-tossed')).toHaveCount(0);
  await page.waitForTimeout(500);
  expect(await shown(page)).toBe('Picture 3');
  await expect(page.locator('.flk-title span')).toHaveText('2 of 4');
  const box = (await page.locator('.flk-current').boundingBox())!;
  expect(Math.abs(box.x + box.width / 2 - 195)).toBeLessThan(2);
});

test('after the last one it goes to the one before, and closes when none are left', async ({ page }) => {
  await start(page, 2, 1);
  await press(page, 'Delete picture');
  await page.waitForTimeout(1100);
  expect(await shown(page)).toBe('Picture 1');
  await press(page, 'Delete picture');
  await expect(page.locator('.flk-viewer')).toHaveCount(0);
  await expect(page.locator('.flk-tile')).toHaveCount(0);
  expect(await page.evaluate(() => document.body.style.overflow)).toBe('');
});
