import { expect, test } from '@playwright/test';

// Headless Chromium can't really float a window, so the browser's part is played here: it takes a moment, like a phone.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    let floating: Element | null = null;
    Object.defineProperty(document, 'pictureInPictureEnabled', { get: () => true });
    Object.defineProperty(document, 'pictureInPictureElement', { get: () => floating });
    HTMLVideoElement.prototype.requestPictureInPicture = async function () {
      await new Promise((done) => setTimeout(done, 250));
      floating = this;
      this.dispatchEvent(new Event('enterpictureinpicture'));
      return {} as PictureInPictureWindow;
    };
    document.exitPictureInPicture = async () => {
      await new Promise((done) => setTimeout(done, 250));
      const was = floating;
      floating = null;
      was?.dispatchEvent(new Event('leavepictureinpicture'));
    };
  });
});

const float = (page: import('@playwright/test').Page) =>
  page.evaluate(() => (window as unknown as { demo: { viewer: { float(): Promise<boolean> } } }).demo.viewer.float());
/** How many different colours the floating picture has: one means it's empty. */
const colours = (page: import('@playwright/test').Page) =>
  page.evaluate(() => {
    const video = document.pictureInPictureElement as HTMLVideoElement;
    const canvas = document.createElement('canvas');
    Object.assign(canvas, { width: 60, height: 60 });
    const context = canvas.getContext('2d')!;
    context.drawImage(video, 0, 0, 60, 60);
    const { data } = context.getImageData(0, 0, 60, 60);
    const seen = new Set<string>();
    for (let i = 0; i < data.length; i += 4) seen.add(`${data[i]! >> 4},${data[i + 1]! >> 4},${data[i + 2]! >> 4}`);
    return { count: seen.size, middle: [...data.slice(4 * (60 * 30 + 30), 4 * (60 * 30 + 30) + 3)] };
  });

test('a picture floats, and follows to the next one', async ({ page }) => {
  await page.goto('/examples/');
  await page.getByText('Album 2', { exact: true }).tap();
  await page.locator('.flk-tile').nth(2).tap();
  await page.waitForTimeout(600);
  expect(await float(page)).toBe(true);
  await page.waitForTimeout(700);
  const first = await colours(page);
  expect(first.count).toBeGreaterThan(5);
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(1300);
  expect((await colours(page)).middle).not.toEqual(first.middle);
  await page.locator('.flk-close').tap();
  await expect.poll(() => page.evaluate(() => document.pictureInPictureElement === null)).toBe(true);
  await expect(page.locator('video')).toHaveCount(0);
});

test('a file floats as it is on screen', async ({ page }) => {
  await page.goto('/examples/?files');
  await page.getByText('Album 2', { exact: true }).tap();
  await page.locator('.flk-tile').first().tap();
  await expect(page.locator('.flk-current .flk-line').first()).toBeVisible();
  expect(await float(page)).toBe(true);
  await page.waitForTimeout(700);
  expect((await colours(page)).count).toBeGreaterThan(4);
});

test('the menu shows how picture in picture turned out', async ({ page }) => {
  await page.goto('/examples/?video');
  await page.getByText('Album 2', { exact: true }).tap();
  await page.locator('.flk-tile').first().tap();
  await page.waitForTimeout(600);
  const more = page.getByRole('button', { name: 'More' });
  const item = page.getByRole('menuitemcheckbox', { name: 'Picture in picture' });
  await more.tap();
  await expect(item).toHaveAttribute('aria-checked', 'false');
  await page.waitForTimeout(350);
  await item.tap();
  // It's something that happens, so the menu goes away.
  await expect(item).toHaveCount(0);
  await page.waitForTimeout(400);
  await more.tap();
  await expect(item).toHaveAttribute('aria-checked', 'true');
  // Closed with the browser's own button while the menu is open.
  await page.evaluate(() => document.exitPictureInPicture());
  await expect(item).toHaveAttribute('aria-checked', 'false');
});
