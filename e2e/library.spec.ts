import { expect, test } from '@playwright/test';
import { touch } from './touch.js';

test('filters add up, menus stay open, and the row steps aside while scrolling', async ({ page }) => {
  await page.goto('/examples/?header');
  await page.getByText('Album 2', { exact: true }).tap();
  const status = page.locator('.sbx-header p');
  await expect(status).toHaveText('240 items');
  await page.getByRole('button', { name: 'Even' }).tap();
  await expect(status).toHaveText('120 items');
  await page.getByRole('button', { name: 'Range' }).tap();
  const menu = page.locator('.sbx-menu.sbx-shown');
  await page.waitForTimeout(400);
  await menu.getByText('First ten').tap();
  await expect(status).toHaveText('5 items');
  await menu.getByText('Last ten').tap();
  await expect(status).toHaveText('10 items');
  await expect(menu).toBeVisible();
  // A tap on a picture behind the menu only closes the menu.
  await page.touchscreen.tap(40, 300);
  await expect(menu).toHaveCount(0);
  await expect(page.locator('.sbx-viewer')).toHaveCount(0);
  await page.getByRole('button', { name: 'All items' }).tap();
  await expect(status).toHaveText('240 items');
  await page.mouse.wheel(0, 900);
  await expect(page.locator('.sbx-tucked')).toHaveCount(1);
  await expect(status).toHaveText(/2026-1\d-\d\d/);
  await page.mouse.wheel(0, -80);
  await expect(page.locator('.sbx-tucked')).toHaveCount(0);
});

test('a GIF plays, pauses, steps and scrubs', async ({ page }) => {
  await page.goto('/examples/?gif');
  await page.getByText('Album 2', { exact: true }).tap();
  await page.locator('.sbx-tile').first().tap();
  const position = page.locator('.sbx-player-time');
  await expect(position).toHaveText(/of 12/);
  await expect(position).not.toHaveText('1 of 12');
  await page.getByRole('button', { name: 'Pause' }).tap();
  const at = Number((await position.innerText()).split(' ')[0]);
  await page.getByRole('button', { name: 'Next frame' }).tap();
  await expect(position).toHaveText(`${(at % 12) + 1} of 12`);
  const finger = await touch(page);
  const track = (await page.locator('.sbx-track').boundingBox())!;
  const y = track.y + track.height / 2;
  await finger.swipe([track.x + 20, y], [track.x + track.width - 2, y]);
  await expect(position).toHaveText('12 of 12');
  await expect(page.locator('.sbx-title span')).toHaveText('1 of 240');
  // Chromium doesn't make a click of a tap that comes right after a drag. No finger is that fast.
  await page.waitForTimeout(400);
  await page.locator('.sbx-play').tap();
  await expect(page.locator('.sbx-playing')).toHaveCount(1);
});

test('the strip moves along with a swipe, and pictures with the strip', async ({ page }) => {
  await page.goto('/examples/');
  await page.getByText('Album 2', { exact: true }).tap();
  await page.locator('.sbx-tile').nth(4).tap();
  await page.waitForTimeout(700);
  const finger = await touch(page);
  const strip = page.locator('.sbx-strip');
  const place = () => strip.evaluate((element) => element.scrollLeft);
  const places = [await place()];
  await finger.down([330, 400]);
  for (let x = 330; x > 90; x -= 60) {
    await finger.move([[x, 400]], [[x - 60, 400]], 4);
    places.push(await place());
  }
  for (let i = 1; i < places.length; i++) expect(places[i]!).toBeGreaterThan(places[i - 1]!);
  await finger.move([[90, 400]], [[330, 400]]);
  expect(Math.abs((await place()) - places[0]!)).toBeLessThan(4);
  await finger.up();
  await page.waitForTimeout(500);
  const y = (await strip.boundingBox())!.y + 20;
  await finger.swipe([330, y], [120, y]);
  await expect(page.locator('.sbx-title span')).not.toHaveText('5 of 240');
  await page.waitForTimeout(900);
  const middle = await strip.evaluate((element) => {
    const { left, width } = element.getBoundingClientRect();
    return [...element.querySelectorAll('.sbx-frame')]
      .map((frame) => frame.getBoundingClientRect())
      .some((box) => Math.abs(box.left + box.width / 2 - left - width / 2) < 2);
  });
  expect(middle).toBe(true);
});

test('dates fit what is on screen, and the title goes to the top', async ({ page }) => {
  await page.goto('/examples/?header&dates&n=2000');
  await page.getByText('Album 2', { exact: true }).tap();
  const first = page.locator('.sbx-date').first();
  const labels = [await first.innerText()];
  for (let i = 0; i < 2; i++) {
    await page.evaluate(() => (window as unknown as { demo: { grid: { zoom(step: 1): void } } }).demo.grid.zoom(1));
    await page.waitForTimeout(600);
    labels.push(await first.innerText());
  }
  expect(labels[0]).toMatch(/\d.*December/);
  expect(labels[2]).toBe('December');
  await page.mouse.wheel(0, 3000);
  await page.waitForTimeout(400);
  await page.locator('.sbx-header h1').tap();
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
});
