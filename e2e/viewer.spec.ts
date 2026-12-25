import { expect, type Page, test } from '@playwright/test';
import { touch } from './touch.js';

for (const look of ['glass', 'material']) {
  test.describe(look, () => {
    test.beforeEach(async ({ page }) => {
      await page.goto(`/examples/?look=${look}`);
      await page.getByText('Album 2', { exact: true }).tap();
    });
    const open = async (page: Page, index: number) => {
      await page.evaluate(
        (i) => (window as unknown as { demo: { grid: { reveal(i: number): void } } }).demo.grid.reveal(i),
        index,
      );
      await page.locator(`.flk-tile[data-index="${index}"]`).tap();
      await expect(page.locator('.flk-viewer:not(.flk-moving)')).toBeVisible();
      await page.waitForTimeout(500);
    };
    const title = (page: Page) => page.locator('.flk-title span');

    test('a swipe can start anywhere', async ({ page }) => {
      const finger = await touch(page);
      await open(page, 4);
      await finger.swipe([330, 110], [90, 115]); // Above the picture.
      await expect(title(page)).toHaveText('6 of 240');
      await page.waitForTimeout(600);
      await finger.swipe([330, 690], [90, 690]); // Below it.
      await expect(title(page)).toHaveText('7 of 240');
      await page.waitForTimeout(600);
      await finger.swipe([366, 32], [120, 36]); // Starting on the details button.
      await expect(title(page)).toHaveText('8 of 240');
      await expect(page.locator('.flk-informed')).toHaveCount(0);
    });

    test('a quick second swipe catches the first', async ({ page }) => {
      const finger = await touch(page);
      await open(page, 4);
      await finger.swipe([330, 400], [60, 400]);
      await page.waitForTimeout(50);
      await finger.swipe([330, 400], [60, 400]);
      await expect(title(page)).toHaveText('7 of 240');
    });

    test('pulling down anywhere goes back, a small pull does not', async ({ page }) => {
      const finger = await touch(page);
      await open(page, 4);
      await finger.swipe([195, 120], [198, 170], 10, 30);
      await page.waitForTimeout(500);
      await expect(page.locator('.flk-viewer')).toBeVisible();
      await finger.swipe([60, 100], [80, 420]);
      await expect(page.locator('.flk-viewer')).toHaveCount(0);
      await expect(page.locator('.flk-tile.flk-away')).toHaveCount(0);
      expect(await page.evaluate(() => document.body.style.overflow)).toBe('');
    });

    test('details follow the finger up, stay while swiping, and go down again', async ({ page }) => {
      const finger = await touch(page);
      await open(page, 4);
      const y = async () => (await page.locator('.flk-info').boundingBox())!.y;
      await finger.down([195, 600]);
      await finger.move([[195, 600]], [[195, 520]]);
      const halfway = await y();
      expect(halfway).toBeLessThan(844);
      await finger.move([[195, 520]], [[195, 380]]);
      expect(await y()).toBeLessThan(halfway);
      await finger.up();
      await page.waitForTimeout(700);
      await expect(page.locator('.flk-info')).toContainText('Picture 5');
      const info = (await page.locator('.flk-info').boundingBox())!;
      const picture = (await page.locator('.flk-slide.flk-current').boundingBox())!;
      expect(picture.y + picture.height).toBeLessThanOrEqual(info.y + 1);
      await finger.swipe([330, 200], [80, 200]);
      await page.waitForTimeout(700);
      await expect(page.locator('.flk-info')).toContainText('Picture 6');
      await finger.swipe([195, 250], [195, 480]);
      await page.waitForTimeout(700);
      await expect(page.locator('.flk-info')).not.toBeVisible();
      await expect(page.locator('.flk-viewer')).toBeVisible();
    });

    test('swiping past the last or first picture goes back', async ({ page }) => {
      const finger = await touch(page);
      await open(page, 239);
      await finger.swipe([330, 400], [250, 400], 10, 30);
      if (look === 'glass') {
        await page.waitForTimeout(600);
        await expect(page.locator('.flk-viewer')).toBeVisible();
        await finger.swipe([350, 400], [60, 400]);
      }
      await expect(page.locator('.flk-viewer')).toHaveCount(0);
      await page.waitForTimeout(100);
      await open(page, 0);
      await finger.swipe([60, 400], [340, 400]);
      await expect(page.locator('.flk-viewer')).toHaveCount(0);
    });

    test('double tap and pinch zoom the picture', async ({ page }) => {
      const finger = await touch(page);
      await open(page, 4);
      const scale = () =>
        page
          .locator('.flk-slide.flk-current')
          .evaluate((element) => new DOMMatrix(getComputedStyle(element).transform).a);
      await page.touchscreen.tap(195, 400);
      await page.waitForTimeout(70);
      await page.touchscreen.tap(195, 400);
      await page.waitForTimeout(700);
      expect(await scale()).toBeCloseTo(2.6, 1);
      await finger.down([150, 400], [240, 400]);
      await finger.move(
        [
          [150, 400],
          [240, 400],
        ],
        [
          [180, 400],
          [210, 400],
        ],
      );
      await finger.up();
      await page.waitForTimeout(800);
      const count = await page.locator('.flk-viewer').count();
      if (count) expect(await scale()).toBeCloseTo(1, 1);
      expect(await page.evaluate(() => visualViewport!.scale)).toBe(1);
    });
  });
}

test('pulling down and swiping past the last can be kept from closing', async ({ page }) => {
  await page.goto('/examples/?stay&n=3');
  await page.getByText('Album 2', { exact: true }).tap();
  await page.locator('.flk-tile[data-index="2"]').tap();
  await expect(page.locator('.flk-viewer:not(.flk-moving)')).toBeVisible();
  await page.waitForTimeout(500);
  const finger = await touch(page);
  const title = page.locator('.flk-title span');
  await finger.swipe([195, 300], [195, 720]);
  await page.waitForTimeout(600);
  await expect(title).toHaveText('3 of 3');
  await finger.swipe([350, 400], [30, 400]);
  await page.waitForTimeout(600);
  await expect(title).toHaveText('3 of 3');
  // The other way it still goes on, and the button still closes.
  await finger.swipe([60, 400], [340, 400]);
  await expect(title).toHaveText('2 of 3');
  await page.waitForTimeout(600);
  await page.locator('.flk-close').tap();
  await expect(page.locator('.flk-viewer')).toHaveCount(0);
});

test('without zooming, the filmstrip or playing by itself', async ({ page }) => {
  await page.goto('/examples/?plain&gif&n=9');
  await page.getByText('Album 2', { exact: true }).tap();
  const finger = await touch(page);
  const tile = page.locator('.flk-tile').first();
  const size = await tile.evaluate((element) => element.clientWidth);
  await finger.down([170, 400], [220, 400]);
  await finger.move(
    [
      [170, 400],
      [220, 400],
    ],
    [
      [60, 400],
      [330, 400],
    ],
  );
  await finger.up();
  await page.waitForTimeout(500);
  expect(await tile.evaluate((element) => element.clientWidth)).toBe(size);

  await page.locator('.flk-tile[data-index="1"]').tap();
  await expect(page.locator('.flk-viewer:not(.flk-moving)')).toBeVisible();
  await expect(page.locator('.flk-strip')).toHaveCount(0);
  await page.waitForTimeout(500);
  for (let i = 0; i < 2; i++) await page.touchscreen.tap(195, 400);
  await page.waitForTimeout(600);
  const scale = await page
    .locator('.flk-current')
    .evaluate((element) => new DOMMatrix(getComputedStyle(element).transform).a);
  expect(scale).toBeCloseTo(1, 2);
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('.flk-current .flk-play')).toBeVisible();
  await expect(page.locator('.flk-playing')).toHaveCount(0);
});

test('for see-through details the picture reaches under them, and the app hears where they are', async ({ page }) => {
  await page.goto('/examples/?look=glass&under=30');
  await page.getByText('Album 2', { exact: true }).tap();
  await page.locator('.flk-tile[data-index="1"]').tap();
  await expect(page.locator('.flk-viewer:not(.flk-moving)')).toBeVisible();
  await page.waitForTimeout(500);
  await page.locator('.flk-info-button').tap();
  await page.waitForTimeout(900);
  const info = (await page.locator('.flk-info').boundingBox())!;
  const picture = (await page.locator('.flk-slide.flk-current').boundingBox())!;
  expect(Math.abs(picture.y + picture.height - info.y - 30)).toBeLessThan(2);
  const open = () => page.locator('.flk-info').evaluate((panel) => Number(panel.dataset.open));
  expect(await open()).toBeCloseTo(1, 1);
  await page.locator('.flk-info-button').tap();
  await expect.poll(open).toBe(0);
});
