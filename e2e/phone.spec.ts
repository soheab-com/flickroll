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
  // Opening it is a tick too.
  expect(await flips()).toHaveLength(2);
  const heart = page.getByRole('button', { name: 'Favourite' });
  await heart.tap();
  await expect(heart).toHaveAttribute('aria-pressed', 'true');
  expect(await flips()).toHaveLength(3);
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
  // The controls can be touched once it has opened.
  await expect(page.locator('.sbx-viewer')).not.toHaveClass(/sbx-moving/);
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

test('swiping ticks where letting go starts to turn the page, and everything under the switch still works', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'vibrate', { value: undefined });
    Object.defineProperty(HTMLInputElement.prototype, 'switch', { value: true, writable: true });
  });
  await page.goto('/examples/?gif');
  await page.getByText('Album 2', { exact: true }).tap();
  await page.locator('.sbx-tile').first().tap();
  await expect(page.locator('.sbx-viewer')).not.toHaveClass(/sbx-moving/);
  const finger = await touch(page);
  const title = page.locator('.sbx-title span');
  const cover = page.locator('.sbx-stage > div > input');
  const place = () => cover.evaluate((element) => element.style.left);

  await finger.down([330, 400]);
  // Moving right away, or it would be holding.
  await finger.move([[330, 400]], [[310, 400]], 3);
  await page.waitForTimeout(250);
  const start = await place();
  await finger.move([[310, 400]], [[270, 400]], 5);
  expect(await place()).toBe(start);
  await finger.move([[270, 400]], [[150, 400]], 5);
  expect(await place()).not.toBe(start);
  // And back, when letting go would no longer do anything.
  await finger.move([[150, 400]], [[300, 400]], 5);
  expect(await place()).toBe(start);
  await finger.up();
  await expect(title).toHaveText('1 of 240');

  // The big play button lies under the switch.
  await page.waitForTimeout(500);
  await page.locator('.sbx-player button').first().tap();
  await expect(page.locator('.sbx-viewer')).not.toHaveClass(/sbx-playing/);
  const play = (await page.locator('.sbx-current .sbx-play').boundingBox())!;
  await page.touchscreen.tap(play.x + play.width / 2, play.y + play.height / 2);
  await expect(page.locator('.sbx-current.sbx-playing, .sbx-current .sbx-playing, .sbx-playing')).not.toHaveCount(0);

  await finger.swipe([330, 400], [70, 400]);
  await expect(title).toHaveText('2 of 240');
  await page.waitForTimeout(500);
  await page.touchscreen.tap(195, 400);
  await page.touchscreen.tap(195, 400);
  await expect(page.locator('.sbx-viewer')).toHaveClass(/sbx-bare/);
});

test('a link that ticks on an iPhone is still followed, once', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'vibrate', { value: undefined });
    Object.defineProperty(HTMLInputElement.prototype, 'switch', { value: true, writable: true });
  });
  await page.goto('/examples/');
  await page.evaluate(async () => {
    const { listenForTaps, tick } = await import('/dist/index.js' as string);
    listenForTaps();
    const count = { clicks: 0, flips: 0 };
    Object.assign(window, { count });
    addEventListener('change', () => count.flips++, true);
    document.body.innerHTML = '<a id="go" href="#there">Go</a><p><a id="stay" href="#wrong">Stay</a></p>';
    document.addEventListener('click', (event) => {
      if (!(event.target as Element).closest('a')) return;
      count.clicks++;
      tick();
      if ((event.target as Element).closest('#stay')) event.preventDefault();
    });
  });
  await page.locator('#go').tap();
  await expect(page).toHaveURL(/#there$/);
  expect(await page.evaluate(() => (window as unknown as { count: object }).count)).toEqual({ clicks: 1, flips: 1 });
  await page.locator('#stay').tap();
  await page.waitForTimeout(100);
  await expect(page).toHaveURL(/#there$/);
});

test('holding a picture and sliding through its menu ticks, and the page stays put', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'vibrate', { value: undefined });
    Object.defineProperty(HTMLInputElement.prototype, 'switch', { value: true, writable: true });
  });
  await page.goto('/examples/?menu');
  await page.getByText('Album 2', { exact: true }).tap();
  await page.evaluate(() => scrollTo(0, 200));
  await page.waitForTimeout(400);
  const finger = await touch(page);
  const tile = page.locator('.sbx-tile[data-index="7"]');
  const box = (await tile.boundingBox())!;
  const from = [box.x + box.width / 2, box.y + box.height / 2] as const;
  const left = () => tile.locator('.sbx-press').evaluate((element) => Number.parseFloat(element.style.left));
  await finger.down(from);
  const start = await left();
  await page.waitForTimeout(700);
  // It moved to have its other half under the finger, for the hold.
  const held = await left();
  expect(Math.abs(held - start)).toBeGreaterThan(2000);
  const choice = (await page.getByRole('menuitem', { name: 'Say 1' }).boundingBox())!;
  await finger.move([from], [[choice.x + 40, choice.y + choice.height / 2]], 12);
  // And back again, for the choice.
  expect(Math.abs((await left()) - held)).toBeGreaterThan(2000);
  expect(await page.evaluate(() => scrollY)).toBe(200);
  await finger.up();
  await expect(page).toHaveTitle('p8');
  await expect(page.locator('.sbx-viewer')).toHaveCount(0);
  await page.waitForTimeout(400);

  // A swipe still scrolls, and the switches stay.
  await finger.swipe([200, 600], [200, 300]);
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => scrollY)).toBeGreaterThan(350);
  await expect(page.locator('.sbx-press')).not.toHaveCount(0);
});

test('pictures drop their switches when those keep the page from scrolling', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'vibrate', { value: undefined });
    Object.defineProperty(HTMLInputElement.prototype, 'switch', { value: true, writable: true });
  });
  await page.goto('/examples/?menu');
  await page.getByText('Album 2', { exact: true }).tap();
  await expect(page.locator('.sbx-press')).not.toHaveCount(0);
  await page.addStyleTag({ content: '.sbx-press { touch-action: none !important; }' });
  const finger = await touch(page);
  await finger.swipe([200, 600], [200, 300], 8, 10);
  await expect(page.locator('.sbx-press')).toHaveCount(0);
  await finger.swipe([200, 600], [200, 300]);
  await page.waitForTimeout(400);
  expect(await page.evaluate(() => scrollY)).toBeGreaterThan(100);
});
