import { expect, test } from '@playwright/test';

const reset =
  'div, p, h2, span, button, ul, li { margin: 0; padding: 0; border: 0; font-size: 100%; font-weight: inherit; }';

for (const width of [390, 1280]) {
  test.describe(`overlay at ${width}px`, () => {
    test.use({ viewport: { width, height: 844 }, reducedMotion: 'reduce' });

    test('the viewer covers a fixed navbar and its menu appears above it', async ({ page }) => {
      await page.goto('/examples/?menu&header');
      await page.getByText('Album 2', { exact: true }).click();
      await page.locator('.flk-tile[data-index="0"]').click();
      // Match the navbar package's fixed positioning and default stack level.
      await page.evaluate(() => {
        const nav = document.createElement('nav');
        nav.style.cssText = 'position:fixed; z-index:900; inset:auto 0 0; height:48px';
        document.body.append(nav);
      });
      const hit = () =>
        page.evaluate(() =>
          Boolean(document.elementFromPoint(innerWidth / 2, innerHeight - 8)?.closest('.flk-viewer')),
        );
      await expect.poll(hit).toBe(true);
      await page.getByRole('button', { name: 'Details' }).click();
      await expect(page.locator('.flk-info')).toBeVisible();
      await page.mouse.click(width * 0.3, 300, { button: 'right' });
      const menu = page.getByRole('menu');
      await expect(menu.getByRole('menuitem', { name: 'Say this' })).toBeVisible();
      expect(
        await menu.evaluate((el) => {
          const { x, y, width, height } = el.getBoundingClientRect();
          return document.elementFromPoint(x + width / 2, y + height / 2)?.closest('.flk-menu') === el;
        }),
      ).toBe(true);
    });

    test('an element reset leaves the filters, player and details in place', async ({ page }) => {
      await page.goto('/examples/?header&video');
      await page.getByText('Album 2', { exact: true }).click();
      const boxes = (selectors: string[]) =>
        page.evaluate(
          (selectors) =>
            selectors.map((selector) => {
              const element = document.querySelector(selector)!;
              const { x, y, width, height } = element.getBoundingClientRect();
              const style = getComputedStyle(element);
              return [x, y, width, height, style.padding, style.fontSize, style.fontWeight];
            }),
          selectors,
        );
      const filters = ['.flk-header', '.flk-filters', '.flk-chip'];
      const starting = await boxes(filters);
      const stylesheet = await page.addStyleTag({ content: reset });
      expect(await boxes(filters)).toEqual(starting);
      await stylesheet.evaluate((element) => element.parentNode?.removeChild(element));
      await page.locator('.flk-tile[data-index="0"]').click();
      await page.getByRole('button', { name: 'Details' }).click();
      await expect(page.locator('.flk-info')).toBeVisible();
      const viewer = [
        '.flk-top',
        '.flk-title',
        '.flk-bottom',
        '.flk-tools',
        '.flk-middle',
        '.flk-player',
        '.flk-track-head',
        '.flk-info',
        '.flk-grabber',
        '.flk-info-body',
      ];
      const opened = await boxes(viewer);
      await page.addStyleTag({ content: reset });
      await expect.poll(() => boxes(viewer)).toEqual(opened);
      const info = page.locator('.flk-info-body');
      await expect(info).toHaveCSS('padding-left', '18px');
      await page.locator('.flk-viewer').getByRole('button', { name: 'Back' }).click();
      await expect(page.locator('.flk-viewer')).toHaveCount(0);
      await page.addStyleTag({ content: ':root { --flk-info-padding: 0px; }' });
      await page.locator('.flk-tile[data-index="0"]').click();
      await page.getByRole('button', { name: 'Details' }).click();
      await expect(info).toHaveCSS('padding-left', '0px');
    });
  });
}
