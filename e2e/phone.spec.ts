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
  await expect(page.locator('.flk-header p')).toHaveText('120 items');
  expect(await flips()).toHaveLength(1);
  await page.locator('.flk-tile').nth(1).tap();
  await expect(page.locator('.flk-viewer')).toHaveCount(1);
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
  expect((await page.locator('.flk-header').boundingBox())!.y).toBe(12);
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
  await page.locator('.flk-tile').first().tap();
  await expect(page.locator('.flk-player-time')).toHaveText(/of 12/);
  // The controls can be touched once it has opened.
  await expect(page.locator('.flk-viewer')).not.toHaveClass(/flk-moving/);
  const finger = await touch(page);
  const track = (await page.locator('.flk-track').boundingBox())!;
  const y = track.y + track.height / 2;
  const cover = page.locator('.flk-track input');
  const place = () => cover.evaluate((element) => element.style.left);
  await finger.down([track.x + 10, y]);
  const seen = new Set([await place()]);
  for (let i = 0; i < 12; i++) {
    const [from, to] = [i, i + 1].map((n) => track.x + 10 + (n * (track.width - 12)) / 12) as [number, number];
    await finger.move([[from, y]], [[to, y]], 3, 15);
    seen.add(await place());
  }
  await finger.up();
  await expect(page.locator('.flk-player-time')).toHaveText('12 of 12');
  await expect(page.locator('.flk-title span')).toHaveText('1 of 240');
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
  await page.locator('.flk-tile').first().tap();
  await expect(page.locator('.flk-viewer')).not.toHaveClass(/flk-moving/);
  const finger = await touch(page);
  const title = page.locator('.flk-title span');
  const cover = page.locator('.flk-stage > div > input');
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
  await page.locator('.flk-player button').first().tap();
  await expect(page.locator('.flk-viewer')).not.toHaveClass(/flk-playing/);
  const play = (await page.locator('.flk-current .flk-play').boundingBox())!;
  await page.touchscreen.tap(play.x + play.width / 2, play.y + play.height / 2);
  await expect(page.locator('.flk-current.flk-playing, .flk-current .flk-playing, .flk-playing')).not.toHaveCount(0);

  await finger.swipe([330, 400], [70, 400]);
  await expect(title).toHaveText('2 of 240');
  await page.waitForTimeout(500);
  await page.touchscreen.tap(195, 400);
  await page.touchscreen.tap(195, 400);
  await expect(page.locator('.flk-viewer')).toHaveClass(/flk-bare/);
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

test('letting go on a choice after holding ticks once, and pictures never keep the page from scrolling', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'vibrate', { value: undefined });
    Object.defineProperty(HTMLInputElement.prototype, 'switch', { value: true, writable: true });
  });
  await page.goto('/examples/?menu');
  await page.getByText('Album 2', { exact: true }).tap();
  const finger = await touch(page);
  // Nothing in the grid may be a switch while a finger can land on it.
  await expect(page.locator('.flk-press')).not.toHaveCount(0);
  await expect(page.locator('.flk-press[switch]')).toHaveCount(0);
  await finger.swipe([200, 600], [200, 300]);
  await page.waitForTimeout(500);
  const scrolled = await page.evaluate(() => scrollY);
  expect(scrolled).toBeGreaterThan(100);

  const at = [200, 420] as const;
  // What Safari sees when the finger lifts.
  await page.evaluate(() => {
    addEventListener('touchend', (event) => {
      Object.assign(window, { lifted: (event.target as Element).matches('.flk-press[switch]') });
    });
  });
  const lifted = () => page.evaluate(() => (window as unknown as { lifted: boolean }).lifted);
  await finger.down(at);
  await page.waitForTimeout(700);
  const choice = (await page.getByRole('menuitem', { name: 'Say 1' }).boundingBox())!;
  await finger.move([at], [[choice.x + 40, choice.y + choice.height / 2]], 12);
  await finger.up();
  await expect(page).toHaveTitle(/^p\d+$/);
  expect(await lifted()).toBe(true);
  await expect(page.locator('.flk-viewer')).toHaveCount(0);
  expect(await page.evaluate(() => scrollY)).toBe(scrolled);

  // Beside the menu: nothing is chosen, so nothing ticks.
  await page.waitForTimeout(400);
  await finger.down(at);
  await page.waitForTimeout(700);
  await finger.move([at], [[380, 830]], 12);
  await finger.up();
  await page.waitForTimeout(300);
  expect(await lifted()).toBe(false);
  await expect(page.locator('.flk-press[switch]')).toHaveCount(0);
});

test('the header looks at where the library starts, not the page', async ({ page }) => {
  await page.goto('/examples/?header');
  await page.getByText('Album 2', { exact: true }).tap();
  await page.evaluate(() => {
    const intro = document.createElement('div');
    intro.style.height = '600px';
    document.querySelector('#page')!.before(intro);
  });
  const header = page.locator('.flk-header');
  await page.evaluate(() => scrollTo(0, 400));
  await page.waitForTimeout(300);
  await expect(header).not.toHaveClass(/flk-over/);
  await expect(header.locator('p')).toHaveText('240 items');
  await page.evaluate(() => scrollTo(0, 900));
  await expect(header).toHaveClass(/flk-over/);
  // The title goes back to the start of the library, with the space the header keeps above itself.
  await header.locator('h1').tap();
  await expect.poll(() => page.evaluate(() => Math.round(scrollY))).toBe(600);
  await expect(header).not.toHaveClass(/flk-over/);
});

test('a tap on a link that brings no click still follows it, but not one that stops a scroll', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'vibrate', { value: undefined });
    Object.defineProperty(HTMLInputElement.prototype, 'switch', { value: true, writable: true });
  });
  await page.goto('/examples/');
  await page.evaluate(async () => {
    const { listenForTaps } = await import('/dist/index.js' as string);
    listenForTaps();
    document.body.innerHTML =
      '<a id="go" href="#there" style="display:block;height:200px">Go</a><p style="height:3000px">';
  });
  // Touches made by a script never turn into a click, like the first tap on an iPhone.
  const tap = () =>
    page.evaluate(() => {
      const target = document.querySelector('#go')!;
      const touch = new Touch({ identifier: 1, target, clientX: 100, clientY: 60 });
      const send = (type: string, touches: Touch[]) =>
        target.dispatchEvent(
          new TouchEvent(type, { bubbles: true, cancelable: true, touches, changedTouches: [touch] }),
        );
      send('touchstart', [touch]);
      send('touchend', []);
    });
  await page.evaluate(() => scrollTo(0, 30));
  await page.waitForTimeout(60);
  await tap();
  await page.waitForTimeout(500);
  await expect(page).not.toHaveURL(/#there$/);
  await tap();
  await expect(page).toHaveURL(/#there$/);
});

test('one tap is enough, and what is under the finger stays the same until it lifts', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'vibrate', { value: undefined });
    Object.defineProperty(HTMLInputElement.prototype, 'switch', { value: true, writable: true });
  });
  for (const query of ['?menu', '?']) {
    await page.goto(`/examples/${query}`);
    await page.getByText('Album 2', { exact: true }).tap();
    // An iPhone only clicks when what would be clicked is the same at the start and the end of a tap.
    await page.evaluate(() => {
      const seen: (Element | null)[] = [];
      Object.assign(window, { seen });
      const look = (touch: Touch) => {
        const under = document.elementFromPoint(touch.clientX, touch.clientY);
        seen.push(under?.closest('input, img, a, button') ?? null);
      };
      addEventListener('touchstart', (event) => look(event.touches[0]!));
      addEventListener('touchend', (event) => look(event.changedTouches[0]!));
    });
    const same = () =>
      page.evaluate(() => {
        const [from, to] = (window as unknown as { seen: Element[] }).seen.splice(0);
        return Boolean(from) && from === to;
      });
    await page.getByRole('button', { name: 'Select' }).tap();
    expect(await same()).toBe(true);
    const tile = page.locator('.flk-tile[data-index="4"]');
    const box = (await tile.boundingBox())!;
    for (const pressed of ['true', 'false', 'true']) {
      await page.touchscreen.tap(box.x + 80, box.y + 80);
      await expect(tile).toHaveAttribute('aria-pressed', pressed);
      expect(await same()).toBe(true);
      await page.waitForTimeout(450);
      await expect(tile).toHaveAttribute('aria-pressed', pressed);
    }
  }
});

test('a switch that presses a picture by itself does not press it twice', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'vibrate', { value: undefined });
    Object.defineProperty(HTMLInputElement.prototype, 'switch', { value: true, writable: true });
  });
  await page.goto('/examples/?menu');
  await page.getByText('Album 2', { exact: true }).tap();
  await page.getByRole('button', { name: 'Select' }).tap();
  const tile = page.locator('.flk-tile[data-index="4"]');
  const box = (await tile.boundingBox())!;
  // Two clicks right after each other, as Safari may send for one tap.
  await page.mouse.click(box.x + 80, box.y + 80, { clickCount: 2, delay: 0 });
  await page.waitForTimeout(500);
  await expect(tile).toHaveAttribute('aria-pressed', 'true');
});
