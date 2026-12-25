import { expect, test } from '@playwright/test';
import { touch } from './touch.js';

test.beforeEach(async ({ page }) => {
  await page.goto('/examples/?n=5000');
  await page.getByText('Album 2', { exact: true }).tap();
});

test('only pictures near the screen exist', async ({ page }) => {
  expect(await page.locator('.flk-tile').count()).toBeLessThan(60);
  await page.evaluate(() => scrollTo(0, 60000));
  await page.waitForTimeout(150);
  expect(await page.locator('.flk-tile').count()).toBeLessThan(80);
  const seen = await page.evaluate(() => document.elementFromPoint(195, 400)?.closest('.flk-tile') !== null);
  expect(seen).toBe(true);
});

test('pinching follows the fingers, keeps their picture and never zooms the page', async ({ page }) => {
  await page.evaluate(() => scrollTo(0, 3000));
  await page.waitForTimeout(150);
  const finger = await touch(page);
  const under = () =>
    page.evaluate(() => document.elementFromPoint(195, 420)?.closest<HTMLElement>('.flk-tile')?.dataset.index);
  const before = await under();
  const width = () =>
    page
      .locator(`.flk-layer:first-child .flk-tile[data-index="${before}"]`)
      .evaluate((e) => e.getBoundingClientRect().width);
  const start = await width();
  await finger.down([165, 420], [225, 420]);
  await finger.move(
    [
      [165, 420],
      [225, 420],
    ],
    [
      [158, 420],
      [232, 420],
    ],
    6,
  );
  const during = await width();
  expect(during / start).toBeCloseTo(74 / 60, 1);
  await finger.move(
    [
      [158, 420],
      [232, 420],
    ],
    [
      [145, 420],
      [245, 420],
    ],
    6,
  );
  await finger.up();
  await page.waitForTimeout(700);
  // It may change column, but it stays at the height of the fingers.
  const box = (await page.locator(`.flk-tile[data-index="${before}"]`).boundingBox())!;
  expect(box.y).toBeLessThan(420);
  expect(box.y + box.height).toBeGreaterThan(420);
  await expect(page.locator('.flk-layer')).toHaveCount(1);
  expect(
    await page
      .locator('.flk-tile')
      .first()
      .evaluate((e) => e.clientWidth),
  ).toBeGreaterThan(start * 1.3);
  expect(await page.evaluate(() => visualViewport!.scale)).toBe(1);
});

test('one long pinch goes through several sizes', async ({ page }) => {
  const finger = await touch(page);
  await finger.down([35, 420], [355, 420]);
  await finger.move(
    [
      [35, 420],
      [355, 420],
    ],
    [
      [165, 420],
      [225, 420],
    ],
    20,
  );
  await finger.up();
  await page.waitForTimeout(700);
  expect(
    await page
      .locator('.flk-tile')
      .first()
      .evaluate((e) => e.clientWidth),
  ).toBeLessThan(50);
  await expect(page.locator('.flk-layer')).toHaveCount(1);
});

test('letting go early goes back to the same size and place', async ({ page }) => {
  await page.evaluate(() => scrollTo(0, 2000));
  await page.waitForTimeout(150);
  const finger = await touch(page);
  await finger.down([165, 420], [225, 420]);
  await finger.move(
    [
      [165, 420],
      [225, 420],
    ],
    [
      [163, 420],
      [227, 420],
    ],
    6,
    30,
  );
  await page.waitForTimeout(100);
  await finger.up();
  await page.waitForTimeout(600);
  expect(await page.evaluate(() => Math.abs(scrollY - 2000))).toBeLessThan(2);
});

test('hold or Select, then swipe across', async ({ page }) => {
  const finger = await touch(page);
  const at = async (index: number) => {
    const box = (await page.locator(`.flk-tile[data-index="${index}"]`).boundingBox())!;
    return [box.x + box.width / 2, box.y + box.height / 2] as const;
  };
  await page.getByText('Select').tap();
  await finger.swipe(await at(3), await at(8), 14);
  await expect(page.locator('.flk-tile[aria-pressed=true]')).toHaveCount(6);
  await page.getByText('Done').tap();
  await finger.down(await at(1));
  await page.waitForTimeout(520);
  await finger.up();
  await expect(page.locator('.flk-tile[aria-pressed=true]')).toHaveCount(1);
  await expect(page.locator('.flk-viewer')).toHaveCount(0);
});

test('stays smooth while pinching 5,000 pictures', async ({ page }) => {
  const finger = await touch(page);
  await page.evaluate(() => {
    const times: number[] = [];
    let last = performance.now();
    const tick = (now: number) => {
      times.push(now - last);
      last = now;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    Object.assign(window, { times });
  });
  await finger.down([165, 420], [225, 420]);
  await finger.move(
    [
      [165, 420],
      [225, 420],
    ],
    [
      [130, 420],
      [260, 420],
    ],
    40,
    14,
  );
  await finger.up();
  await page.waitForTimeout(400);
  const times = await page.evaluate(() => (window as unknown as { times: number[] }).times);
  const slow = times.filter((time) => time > 34).length;
  test.info().annotations.push({
    type: 'frames',
    description: `${times.length} frames, ${slow} slow, worst ${Math.round(Math.max(...times))} ms`,
  });
  console.log(test.info().annotations.at(-1)?.description);
  expect(slow / times.length).toBeLessThan(0.15);
});

/** Two fingers next to each other at a height, `apart` from one another. */
const pair = (apart: number, y = 420, x = 195) =>
  [
    [x - apart / 2, y],
    [x + apart / 2, y],
  ] as const;

test('zooming in until one picture is left opens it from where it is, and pinching it smaller goes back', async ({
  page,
}) => {
  await page.evaluate(() => scrollTo(0, 3000));
  await page.waitForTimeout(150);
  const finger = await touch(page);
  const under = await page.evaluate(
    () => document.elementFromPoint(195, 420)?.closest<HTMLElement>('.flk-tile')?.dataset.index,
  );
  // Through the largest size in one go, up to nearly as wide as the screen.
  await finger.down(...pair(80));
  await finger.move(pair(80), pair(230), 20);
  const chosen = page.locator('.flk-layer .flk-chosen');
  await expect(chosen).toHaveAttribute('data-index', under!);
  const others = page.locator('.flk-layer .flk-tile:not(.flk-chosen)').first();
  expect(Number(await others.evaluate((tile) => getComputedStyle(tile).opacity))).toBeLessThan(0.6);
  // The first frame of the open picture lies where the picture in the grid was.
  await page.evaluate(() => {
    const box = (element: Element) => {
      const { left, top, width, height } = element.getBoundingClientRect();
      return { x: left + width / 2, y: top + height / 2, size: Math.min(width, height) };
    };
    const seen: object[] = [box(document.querySelector('.flk-chosen')!)];
    Object.assign(window, { seen });
    new MutationObserver((_, watch) => {
      const slide = document.querySelector('.flk-slide.flk-current');
      if (!slide) return;
      seen.push(box(slide));
      watch.disconnect();
    }).observe(document.body, { childList: true });
  });
  await finger.up();
  await expect(page.locator('.flk-viewer:not(.flk-moving)')).toBeVisible();
  await expect(page.locator('.flk-title span')).toHaveText(`${Number(under) + 1} of 5000`);
  type Seen = { x: number; y: number; size: number };
  const [was, now] = await page.evaluate(() => (window as unknown as { seen: Seen[] }).seen);
  for (const key of ['x', 'y', 'size'] as const) expect(Math.abs(was![key] - now![key])).toBeLessThan(6);

  // The grid is itself again underneath, with the picture in view.
  await page.waitForTimeout(700);
  await expect(page.locator('.flk-pinching, .flk-chosen')).toHaveCount(0);
  const scale = () =>
    page.locator('.flk-slide.flk-current').evaluate((slide) => new DOMMatrix(getComputedStyle(slide).transform).a);
  expect(await scale()).toBeCloseTo(1, 2);

  // A little smaller comes back. It stays in the fingers all the way.
  await finger.down(...pair(200));
  await finger.move(pair(200), pair(180), 8, 20);
  expect(await scale()).toBeCloseTo(0.9, 1);
  await page.waitForTimeout(150);
  await finger.up();
  await page.waitForTimeout(600);
  expect(await scale()).toBeCloseTo(1, 2);
  await expect(page.locator('.flk-viewer')).not.toHaveClass(/flk-moving/);

  await finger.down(...pair(200));
  await finger.move(pair(200), pair(110), 10);
  expect(await scale()).toBeCloseTo(0.55, 1);
  await finger.up();
  await expect(page.locator('.flk-viewer')).toHaveCount(0);
  const box = (await page.locator(`.flk-tile[data-index="${under}"]`).boundingBox())!;
  expect(box.y).toBeGreaterThan(-1);
  expect(box.y + box.height).toBeLessThan(845);
  await expect(page.locator('.flk-away')).toHaveCount(0);
});

test('only a little past the largest size goes back to it, and nothing opens while selecting', async ({ page }) => {
  const finger = await touch(page);
  const zoom = () =>
    page.evaluate(() => (window as unknown as { demo: { grid: { zoom(d: -1): void } } }).demo.grid.zoom(-1));
  await zoom();
  await page.waitForTimeout(700);
  const tile = page.locator('.flk-tile').first();
  const size = await tile.evaluate((element) => element.clientWidth);
  await finger.down(...pair(200));
  await finger.move(pair(200), pair(225), 8, 20);
  await page.waitForTimeout(150);
  await finger.up();
  await page.waitForTimeout(700);
  await expect(page.locator('.flk-viewer, .flk-pinching, .flk-chosen')).toHaveCount(0);
  expect((await tile.boundingBox())!.width).toBeCloseTo(size, 0);

  await page.evaluate(() =>
    (window as unknown as { demo: { grid: { select(on: boolean): void } } }).demo.grid.select(true),
  );
  await finger.down(...pair(100));
  await finger.move(pair(100), pair(300), 10);
  await finger.up();
  await page.waitForTimeout(700);
  await expect(page.locator('.flk-viewer')).toHaveCount(0);
  expect((await tile.boundingBox())!.width).toBeCloseTo(size, 0);
});

test('zooming in and out can be kept from opening and closing', async ({ page }) => {
  await page.goto('/examples/?stay&files');
  await page.getByText('Album 2', { exact: true }).tap();
  const finger = await touch(page);
  await finger.down(...pair(60));
  await finger.move(pair(60), pair(360), 20);
  await finger.up();
  await page.waitForTimeout(700);
  await expect(page.locator('.flk-viewer, .flk-pinching, .flk-chosen')).toHaveCount(0);
  const wide = await page
    .locator('.flk-tile')
    .first()
    .evaluate((tile) => tile.clientWidth);
  expect(wide).toBeLessThan(200);

  const slide = page.locator('.flk-slide.flk-current');
  const scale = () => slide.evaluate((element) => new DOMMatrix(getComputedStyle(element).transform).a);
  // A picture, and a file, which does its own pinching.
  for (const index of [12, 0]) {
    await page.locator(`.flk-tile[data-index="${index}"]`).tap();
    await expect(page.locator('.flk-viewer:not(.flk-moving)')).toBeVisible();
    await page.waitForTimeout(500);
    await finger.down(...pair(300));
    await finger.move(pair(300), pair(80), 14);
    // It gives a little, so it doesn't feel stuck, and the grid stays out of sight.
    expect(await scale()).toBeGreaterThan(0.7);
    await expect(page.locator('.flk-veil')).toHaveCSS('opacity', '1');
    await finger.up();
    await page.waitForTimeout(600);
    expect(await scale()).toBeCloseTo(1, 2);
    await page.locator('.flk-close').tap();
    await expect(page.locator('.flk-viewer')).toHaveCount(0);
  }
});
