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
