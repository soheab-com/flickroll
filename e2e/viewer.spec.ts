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
      await page.locator(`.sbx-tile[data-index="${index}"]`).tap();
      await expect(page.locator('.sbx-viewer:not(.sbx-moving)')).toBeVisible();
      await page.waitForTimeout(500);
    };
    const title = (page: Page) => page.locator('.sbx-title span');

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
      await expect(page.locator('.sbx-informed')).toHaveCount(0);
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
      await expect(page.locator('.sbx-viewer')).toBeVisible();
      await finger.swipe([60, 100], [80, 420]);
      await expect(page.locator('.sbx-viewer')).toHaveCount(0);
      await expect(page.locator('.sbx-tile.sbx-away')).toHaveCount(0);
      expect(await page.evaluate(() => document.body.style.overflow)).toBe('');
    });

    test('details follow the finger up, stay while swiping, and go down again', async ({ page }) => {
      const finger = await touch(page);
      await open(page, 4);
      const y = async () => (await page.locator('.sbx-info').boundingBox())!.y;
      await finger.down([195, 600]);
      await finger.move([[195, 600]], [[195, 520]]);
      const halfway = await y();
      expect(halfway).toBeLessThan(844);
      await finger.move([[195, 520]], [[195, 380]]);
      expect(await y()).toBeLessThan(halfway);
      await finger.up();
      await page.waitForTimeout(700);
      await expect(page.locator('.sbx-info')).toContainText('Picture 5');
      const info = (await page.locator('.sbx-info').boundingBox())!;
      const picture = (await page.locator('.sbx-slide.sbx-current').boundingBox())!;
      expect(picture.y + picture.height).toBeLessThanOrEqual(info.y + 1);
      await finger.swipe([330, 200], [80, 200]);
      await page.waitForTimeout(700);
      await expect(page.locator('.sbx-info')).toContainText('Picture 6');
      await finger.swipe([195, 250], [195, 480]);
      await page.waitForTimeout(700);
      await expect(page.locator('.sbx-info')).not.toBeVisible();
      await expect(page.locator('.sbx-viewer')).toBeVisible();
    });

    test('swiping past the last or first picture goes back', async ({ page }) => {
      const finger = await touch(page);
      await open(page, 239);
      await finger.swipe([330, 400], [250, 400], 10, 30);
      if (look === 'glass') {
        await page.waitForTimeout(600);
        await expect(page.locator('.sbx-viewer')).toBeVisible();
        await finger.swipe([350, 400], [60, 400]);
      }
      await expect(page.locator('.sbx-viewer')).toHaveCount(0);
      await page.waitForTimeout(100);
      await open(page, 0);
      await finger.swipe([60, 400], [340, 400]);
      await expect(page.locator('.sbx-viewer')).toHaveCount(0);
    });

    test('double tap and pinch zoom the picture', async ({ page }) => {
      const finger = await touch(page);
      await open(page, 4);
      const scale = () =>
        page
          .locator('.sbx-slide.sbx-current')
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
      const count = await page.locator('.sbx-viewer').count();
      if (count) expect(await scale()).toBeCloseTo(1, 1);
      expect(await page.evaluate(() => visualViewport!.scale)).toBe(1);
    });
  });
}
