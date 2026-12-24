import { expect, test } from '@playwright/test';

const builder = '/scratch/site/builder/';
const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
});
test.afterEach(() => expect(errors).toEqual([]));

test('what is chosen shows in the preview, the code and the link', async ({ page }) => {
  await page.goto(builder);
  const preview = page.locator('#preview');
  const code = page.locator('.result code');
  await expect(preview.locator('.flk-tile').first()).toBeVisible();
  await expect(preview.locator('.flk-header h1')).toHaveText('Library');
  await page.getByRole('button', { name: 'Material', exact: true }).tap();
  await expect(preview.locator('.flk-grid')).toHaveAttribute('data-look', 'material');
  await expect(code).toContainText("look: 'material'");
  // The usual space of the other look comes along, so it isn't in the code.
  await expect(code).not.toContainText('gap:');
  await page.getByText('Header', { exact: true }).tap();
  await page.getByLabel('Title').fill('Holiday');
  await expect(preview.locator('.flk-header h1')).toHaveText('Holiday');
  await page.getByText('Colours of your own').tap();
  await page.getByLabel('Accent', { exact: true }).fill('#00aa55');
  await page.getByRole('tab', { name: 'CSS' }).tap();
  await expect(code).toContainText('--flk-accent: #00aa55;');
  await page.reload();
  await expect(preview.locator('.flk-header h1')).toHaveText('Holiday');
  await page.getByRole('button', { name: 'Start over' }).tap();
  await expect(preview.locator('.flk-header h1')).toHaveText('Library');
  expect(new URL(page.url()).hash).toBe('');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(
    0,
  );
});

test('the preview is the real thing: open, delete with a question, and it is gone', async ({ page }) => {
  await page.goto(builder);
  const count = page.locator('#preview .flk-header p');
  await expect(count).toHaveText('44 items');
  await page.locator('#preview .flk-tile').nth(1).tap();
  await expect(page.locator('.flk-viewer')).toHaveCount(1);
  await page.waitForTimeout(600);
  await page.getByRole('button', { name: 'Delete' }).tap();
  await expect(page.locator('.flk-menu-note')).toBeVisible();
  await page.waitForTimeout(300);
  await page.getByRole('menuitem', { name: 'Delete' }).tap();
  await page.waitForTimeout(900);
  await page.keyboard.press('Escape');
  await expect(page.locator('.flk-viewer')).toHaveCount(0);
  await expect(count).toHaveText('43 items');
});

test('the open groups, the screen and the kind of code stay through a reload', async ({ page }) => {
  await page.goto(builder);
  const open = () => page.locator('.panel > details').evaluateAll((all) => all.map((group) => group.matches('[open]')));
  await page.locator('.panel > details').last().locator('summary').tap();
  await page.getByRole('button', { name: 'Tablet' }).tap();
  await page.getByRole('tab', { name: 'CSS' }).tap();
  const before = await open();
  await page.reload();
  expect(await open()).toEqual(before);
  await expect(page.getByRole('button', { name: 'Tablet' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.screen')).toHaveAttribute('data-screen', 'tablet');
  await expect(page.getByRole('tab', { name: 'CSS' })).toHaveAttribute('aria-selected', 'true');
});
