import { expect, test } from '@playwright/test';
import { touch } from './touch.js';

test('on an iPhone a tap that does something flips a hidden switch once, and still does its work once', async ({
  page,
}) => {
  // Like Safari: no vibration, but switches. Chromium plays no tick, so the flip is what's checked.
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'vibrate', { value: undefined });
    Object.defineProperty(HTMLInputElement.prototype, 'switch', { value: false, writable: true });
    const flips: boolean[] = [];
    Object.assign(window, { flips });
    addEventListener('change', (event) => flips.push(event.isTrusted), true);
  });
  const flips = () => page.evaluate(() => (window as unknown as { flips: boolean[] }).flips);
  await page.goto('/examples/?header');
  await page.getByText('Album 2', { exact: true }).tap();
  await page.getByRole('button', { name: 'Even' }).tap();
  await expect(page.locator('.sbx-header p')).toHaveText('120 items');
  expect(await flips()).toHaveLength(1);
  await page.locator('.sbx-tile').nth(1).tap();
  await expect(page.locator('.sbx-viewer')).toHaveCount(1);
  await page.waitForTimeout(700);
  // Opening a picture asks for no tick.
  expect(await flips()).toHaveLength(1);
  const heart = page.getByRole('button', { name: 'Favourite' });
  await heart.tap();
  await expect(heart).toHaveAttribute('aria-pressed', 'true');
  expect(await flips()).toHaveLength(2);
  await page.waitForTimeout(600);
  await expect(page.locator('label')).toHaveCount(0);
});

test('nothing in the header touches the edge, unless its colour is wanted', async ({ page }) => {
  await page.goto('/examples/?header');
  await page.getByText('Album 2', { exact: true }).tap();
  const theme = () => page.locator('meta[name=theme-color]').getAttribute('content');
  const start = await theme();
  await page.mouse.wheel(0, 900);
  await page.waitForTimeout(400);
  expect((await page.locator('.sbx-header').boundingBox())!.y).toBe(12);
  expect(await theme()).toMatch(/^rgb/);
  await page.mouse.wheel(0, -2000);
  await page.waitForTimeout(400);
  expect(await theme()).toBe(start);
});

test('scrubbing works the same with the switch for ticks under the finger', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'vibrate', { value: undefined });
    Object.defineProperty(HTMLInputElement.prototype, 'switch', { value: true, writable: true });
  });
  await page.goto('/examples/?gif');
  await page.getByText('Album 2', { exact: true }).tap();
  await page.locator('.sbx-tile').first().tap();
  await expect(page.locator('.sbx-player-time')).toHaveText(/of 12/);
  const finger = await touch(page);
  const track = (await page.locator('.sbx-track').boundingBox())!;
  const y = track.y + track.height / 2;
  const cover = page.locator('.sbx-track input');
  const place = () => cover.evaluate((element) => element.style.left);
  await finger.down([track.x + 10, y]);
  const seen = new Set([await place()]);
  for (let i = 0; i < 12; i++) {
    const [from, to] = [i, i + 1].map((n) => track.x + 10 + (n * (track.width - 12)) / 12) as [number, number];
    await finger.move([[from, y]], [[to, y]], 3, 15);
    seen.add(await place());
  }
  await finger.up();
  await expect(page.locator('.sbx-player-time')).toHaveText('12 of 12');
  await expect(page.locator('.sbx-title span')).toHaveText('1 of 240');
  // Both halves have been under the finger.
  expect(seen.size).toBe(2);
});
