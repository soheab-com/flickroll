import { expect, type Page, test } from '@playwright/test';
import { touch } from './touch.js';

const open = async (page: Page, index: number) => {
  await page.goto('/examples/?files');
  await page.getByText('Album 2', { exact: true }).tap();
  await page.locator(`.flk-tile[data-index="${index}"]`).tap();
  await page.waitForTimeout(700);
};
const doc = (page: Page) => page.locator('.flk-current .flk-doc');

test('files are only shown: nothing in them runs', async ({ page }) => {
  const dialogs: string[] = [];
  const outside: string[] = [];
  page.on('dialog', (dialog) => {
    dialogs.push(dialog.message());
    void dialog.dismiss();
  });
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (!['127.0.0.1', ''].includes(url.hostname) || url.pathname.endsWith('/x') || url.pathname.includes('sandbox'))
      outside.push(request.url());
  });
  await open(page, 0);
  const title = await page.title();
  for (let i = 0; i < 10; i++) {
    await expect(doc(page).locator('.flk-line, .flk-pdf-text span').first()).toBeAttached();
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(450);
  }
  expect(await page.evaluate(() => 'fileRan' in globalThis)).toBe(false);
  expect(await page.title()).toBe(title);
  expect(dialogs).toEqual([]);
  expect(outside).toEqual([]);
  expect(await page.locator('.flk-doc script, .flk-doc img, .flk-doc iframe, .flk-doc a, .flk-doc input').count()).toBe(
    0,
  );
});

test('a hostile page is shown as its own text', async ({ page }) => {
  await open(page, 8);
  await expect(doc(page)).toContainText('<h1 style="position:fixed;inset:0">Broke out of the page</h1>');
  await expect(doc(page)).toContainText('onerror="globalThis.fileRan = true"');
});

test('text: colours, finding, wrapping and copying', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page, 0);
  await expect(page.locator('.flk-reader-about')).toHaveText('Python, 37 lines');
  await expect(
    doc(page)
      .locator('.flk-keyword')
      .filter({ hasText: /^async$/ })
      .first(),
  ).toBeVisible();
  const wide = () => doc(page).evaluate((element) => element.scrollWidth > element.clientWidth + 4);
  expect(await wide()).toBe(false);
  await page.getByRole('button', { name: 'More' }).tap();
  await page.waitForTimeout(350);
  await page.getByText('Wrap long lines').tap();
  expect(await wide()).toBe(true);
  await page.getByText('Wrap long lines').tap();
  await page.touchscreen.tap(30, 120);
  await page.waitForTimeout(400);
  await page.getByRole('button', { name: 'Find' }).tap();
  await page.getByRole('searchbox').fill('preview');
  await expect(page.locator('.flk-reader-count')).toHaveText('1 of 7');
  await page.keyboard.press('Enter');
  await expect(page.locator('.flk-reader-count')).toHaveText('2 of 7');
  await expect(doc(page).locator('.flk-line-now')).toContainText('Preview');
  await page.getByRole('button', { name: 'Stop finding' }).tap();
  await page.getByRole('button', { name: 'Copy everything' }).tap();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied.startsWith('"""Works out what a picture looks like."""')).toBe(true);
});

test('scrolls by itself, swipes to the next file, and the title goes back to the top', async ({ page }) => {
  await open(page, 0);
  const finger = await touch(page);
  const top = () => doc(page).evaluate((element) => element.scrollTop);
  await finger.swipe([195, 560], [195, 200]);
  await page.waitForTimeout(500);
  expect(await top()).toBeGreaterThan(100);
  await expect(page.locator('.flk-viewer:not(.flk-bare)')).toBeVisible();
  await page.locator('.flk-title').tap();
  await expect.poll(top).toBe(0);
  await finger.swipe([330, 400], [70, 405]);
  await expect(page.locator('.flk-title span')).toHaveText('2 of 240');
});

test('JSON can be tidied and CSV shown as a table', async ({ page }) => {
  await open(page, 5);
  await page.getByRole('button', { name: 'More' }).tap();
  await page.waitForTimeout(350);
  await page.getByText('Tidy layout').tap();
  await expect(doc(page)).toContainText('"id": 12345678901234567890');
  await open(page, 6);
  await page.getByRole('button', { name: 'More' }).tap();
  await page.waitForTimeout(350);
  await page.getByText('As a table').tap();
  await expect(doc(page).locator('td').filter({ hasText: 'Cliffs, from above' })).toBeVisible();
});

test('PDF: pages, text and finding', async ({ page }) => {
  await open(page, 9);
  await expect(page.locator('.flk-reader-about')).toHaveText('Page 1 of 3');
  await expect(doc(page).locator('canvas').first()).toBeVisible();
  await expect(doc(page).locator('.flk-pdf-text').first()).toContainText('A field guide to the coast');
  await page.getByRole('button', { name: 'Find' }).tap();
  await page.getByRole('searchbox').fill('oystercatcher');
  await expect(page.locator('.flk-reader-count')).toHaveText('1 of 2');
  await expect(page.locator('.flk-reader-about')).toHaveText('Page 2 of 3');
});

const pair = (apart: number) =>
  [
    [195 - apart / 2, 400],
    [195 + apart / 2, 400],
  ] as const;
const scale = (page: Page) =>
  page.locator('.flk-slide.flk-current').evaluate((slide) => new DOMMatrix(getComputedStyle(slide).transform).a);

test('pinching a text file changes its letters, and smaller than usual it goes back to the grid', async ({ page }) => {
  await open(page, 0);
  const finger = await touch(page);
  const letters = () =>
    doc(page).evaluate((element) => getComputedStyle(element).getPropertyValue('--flk-size').trim());
  const pinch = async (from: number, to: number) => {
    await finger.down(...pair(from));
    await finger.move(pair(from), pair(to), 12, 16);
  };
  expect(await letters()).toBe('13px');
  await pinch(100, 170);
  await finger.up();
  await page.waitForTimeout(500);
  expect(await letters()).toBe('21px');
  expect(await scale(page)).toBe(1);
  // It isn't a tap either.
  await expect(page.locator('.flk-bare')).toHaveCount(0);

  // Back to its usual size first. The file itself stays where it is.
  await pinch(200, 130);
  expect(await letters()).toBe('14px');
  expect(await scale(page)).toBe(1);
  await finger.up();
  await page.waitForTimeout(300);

  // A little further springs back, with the letters as they were.
  await pinch(200, 165);
  expect(await letters()).toBe('13px');
  expect(await scale(page)).toBeLessThan(0.95);
  await page.waitForTimeout(150);
  await finger.up();
  await page.waitForTimeout(600);
  expect(await scale(page)).toBe(1);
  await expect(page.locator('.flk-viewer')).not.toHaveClass(/flk-moving/);

  await pinch(220, 110);
  expect(await letters()).toBe('13px');
  await finger.up();
  await expect(page.locator('.flk-viewer')).toHaveCount(0);
  await expect(page.locator('.flk-away')).toHaveCount(0);
});

test('a PDF goes back to the grid in the same way', async ({ page }) => {
  await open(page, 9);
  await expect(doc(page).locator('canvas').first()).toBeVisible();
  const finger = await touch(page);
  const width = () =>
    doc(page)
      .locator('canvas')
      .first()
      .evaluate((canvas) => canvas.getBoundingClientRect().width);
  const usual = await width();
  await finger.down(...pair(100));
  await finger.move(pair(100), pair(160), 12, 16);
  await finger.up();
  await expect.poll(width).toBeGreaterThan(usual * 1.4);
  expect(await scale(page)).toBe(1);
  await finger.down(...pair(260));
  await finger.move(pair(260), pair(100), 16, 16);
  expect(await scale(page)).toBeLessThan(0.75);
  await finger.up();
  await expect(page.locator('.flk-viewer')).toHaveCount(0);
});

test('a file opens by zooming in on it, and Ctrl and the wheel zoom out of it', async ({ page }) => {
  await page.goto('/examples/?files');
  await page.getByText('Album 2', { exact: true }).tap();
  const tile = (await page.locator('.flk-tile[data-index="0"]').boundingBox())!;
  const [x, y] = [tile.x + tile.width / 2, tile.y + tile.height / 2];
  const finger = await touch(page);
  const at = (apart: number) =>
    [
      [x - apart / 2, y],
      [x + apart / 2, y],
    ] as const;
  await finger.down(...at(40));
  await finger.move(at(40), at(125), 16, 16);
  await finger.up();
  await expect(page.locator('.flk-viewer:not(.flk-moving)')).toBeVisible();
  await expect(doc(page).locator('.flk-line').first()).toBeVisible();
  await page.waitForTimeout(700);
  await page.mouse.move(195, 400);
  await page.keyboard.down('Control');
  for (let i = 0; i < 3; i++) await page.mouse.wheel(0, 40);
  await page.keyboard.up('Control');
  await expect(page.locator('.flk-viewer')).toHaveCount(0);
});
