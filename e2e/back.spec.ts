import { expect, test } from '@playwright/test';
import { touch } from './touch.js';

for (const look of ['glass', 'material']) {
  test.describe(look, () => {
    test.beforeEach(async ({ page }) => {
      await page.goto(`/examples/?look=${look}`);
      await page.evaluate(() => scrollTo(0, 300));
      await page.getByText('Album 7', { exact: true }).tap();
      await page.waitForTimeout(200);
    });

    test('swiping back shows the previous page and restores its place', async ({ page }) => {
      const finger = await touch(page);
      await finger.down([150, 500]);
      await finger.move([[150, 500]], [[260, 505]]);
      await expect(page.locator('.flk-behind')).toContainText('Album 7');
      if (look === 'material') await expect(page.locator('.flk-arrow.flk-armed')).toBeVisible();
      await page.screenshot({ path: `test-results/back-${look}.png` });
      await finger.move([[260, 505]], [[370, 505]]);
      await finger.up();
      await expect(page.getByRole('heading', { name: 'Albums' })).toBeAttached();
      await expect(page.locator('.flk-behind, .flk-shade')).toHaveCount(0);
      expect(await page.evaluate(() => scrollY)).toBe(300);
      expect(await page.locator('#page').getAttribute('style')).toBeFalsy();
    });

    test('the corners show the previous page, not black', async ({ page }) => {
      test.skip(look === 'material', 'its page has no edge in the corner of the screen');
      const finger = await touch(page);
      await finger.down([150, 500]);
      await finger.move([[150, 500]], [[290, 500]]);
      const shot = (await page.screenshot()).toString('base64');
      const corner = await page.evaluate(async (data) => {
        const image = new Image();
        image.src = `data:image/png;base64,${data}`;
        await image.decode();
        const canvas = document.createElement('canvas');
        Object.assign(canvas, { width: image.width, height: image.height });
        const context = canvas.getContext('2d')!;
        context.drawImage(image, 0, 0);
        const left = document.querySelector('#page')!.getBoundingClientRect().left;
        const scale = image.width / innerWidth;
        return [...context.getImageData((left + 3) * scale, 3 * scale, 1, 1).data.slice(0, 3)];
      }, shot);
      expect(Math.max(...corner)).toBeGreaterThan(40);
      await finger.up();
    });

    test('a short swipe stays', async ({ page }) => {
      const finger = await touch(page);
      await finger.swipe([150, 500], [195, 500], 10, 30);
      await page.waitForTimeout(900);
      await expect(page.getByRole('heading', { name: 'Album 7' })).toBeVisible();
      await expect(page.locator('.flk-behind, .flk-shade, .flk-arrow')).toHaveCount(0);
      await expect(page.locator('.flk-viewer')).toHaveCount(0);
    });

    test('scrolling, selecting and sideways rows are left alone', async ({ page }) => {
      const finger = await touch(page);
      await finger.swipe([150, 600], [170, 300]);
      await page.waitForTimeout(300);
      expect(await page.evaluate(() => scrollY)).toBeGreaterThan(150);
      await page.evaluate(() => scrollTo(0, 0));
      await page.getByText('Select').tap();
      await finger.swipe([60, 400], [330, 400]);
      await expect(page.locator('.flk-behind')).toHaveCount(0);
      await expect(page.locator('.flk-tile[aria-pressed=true]').first()).toBeVisible();
    });
  });
}
