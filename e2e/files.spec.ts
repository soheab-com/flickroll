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

test('pinching a file is not a tap', async ({ page }) => {
  await open(page, 0);
  const finger = await touch(page);
  await finger.down([120, 400], [270, 400]);
  await finger.move(
    [
      [120, 400],
      [270, 400],
    ],
    [
      [160, 400],
      [230, 400],
    ],
  );
  await finger.up();
  await page.waitForTimeout(500);
  await expect(page.locator('.flk-viewer')).toBeVisible();
  await expect(page.locator('.flk-bare')).toHaveCount(0);
});
