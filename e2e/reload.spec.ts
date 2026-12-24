import { expect, test } from '@playwright/test';

test('a reload comes back to the same place, filters, zoom and open picture', async ({ page }) => {
  await page.goto('/examples/?header&keep&n=900');
  await page.getByText('Album 2', { exact: true }).tap();
  await page.getByRole('button', { name: 'Even' }).tap();
  await page.evaluate(() => (window as unknown as { demo: { grid: { zoom(step: 1): void } } }).demo.grid.zoom(1));
  await page.waitForTimeout(700);
  await page.evaluate(() => scrollTo(0, 2345));
  await page.waitForTimeout(400);
  const see = () =>
    page.evaluate(() => {
      const tile = document.elementFromPoint(195, 420)!.closest('.sbx-tile')!;
      return [tile.getAttribute('aria-label'), Math.round(tile.getBoundingClientRect().top), tile.clientWidth];
    });
  const before = await see();
  await page.reload();
  await page.waitForTimeout(600);
  expect(await see()).toEqual(before);
  await expect(page.locator('.sbx-header p')).not.toHaveText(/items/);

  await page.touchscreen.tap(195, 420);
  await page.waitForTimeout(700);
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(700);
  const title = await page.locator('.sbx-title span').innerText();
  await page.reload();
  await expect(page.locator('.sbx-title span')).toHaveText(title);
  expect(title).toMatch(/of 450/);
  await page.locator('.sbx-close').tap();
  await expect(page.locator('.sbx-viewer')).toHaveCount(0);
  await page.waitForTimeout(400);
  await page.reload();
  await page.waitForTimeout(500);
  await expect(page.locator('.sbx-viewer')).toHaveCount(0);
});

test('the place survives turning the phone', async ({ page }) => {
  await page.goto('/examples/?keep&n=900');
  await page.getByText('Album 2', { exact: true }).tap();
  await page.evaluate(() => scrollTo(0, 6000));
  await page.waitForTimeout(400);
  const top = () =>
    page.evaluate(() => (window as unknown as { demo: { grid: { place: { id: string } } } }).demo.grid.place.id);
  const before = Number((await top()).slice(1));
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForTimeout(500);
  expect(Math.abs(Number((await top()).slice(1)) - before)).toBeLessThanOrEqual(6);
  await page.reload();
  await page.waitForTimeout(500);
  expect(Math.abs(Number((await top()).slice(1)) - before)).toBeLessThanOrEqual(6);
});
