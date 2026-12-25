import { expect, test } from '@playwright/test';

const docs = '/scratch/site/docs/';
const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
});
test.afterEach(() => expect(errors).toEqual([]));

test('every example in the docs starts, and nothing sticks out', async ({ page }) => {
  await page.goto(docs);
  for (const figure of await page.locator('[data-live]').all()) {
    await figure.scrollIntoViewIfNeeded();
    const name = await figure.getAttribute('data-live');
    if (!['ticks', 'locks'].includes(name!)) await expect(figure.locator('.flk-tile').first()).toBeVisible();
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  // The tables come from the source, so they have what is in there.
  await page.locator('.api summary', { hasText: 'GridOptions' }).click();
  await expect(page.locator('.member', { hasText: 'selectable' }).first()).toBeVisible();
});

test('the playground changes the grid and the code together', async ({ page }) => {
  await page.goto(docs);
  const figure = page.locator('[data-live=playground]');
  await figure.scrollIntoViewIfNeeded();
  const code = page.locator('[data-code=playground] code');
  await expect(code).toContainText("look: 'glass'");
  await figure.getByRole('button', { name: 'Material' }).click();
  await expect(code).toContainText("look: 'material'");
  await expect(figure.locator('.flk-grid')).toHaveAttribute('data-look', 'material');
  await figure.getByRole('button', { name: 'Whole pictures' }).click();
  await expect(code).toContainText("shape: 'whole'");
  await figure.getByLabel('Selecting').uncheck();
  await expect(code).not.toContainText('selectable');
  await expect(figure.locator('.flk-check')).toHaveCount(0);
});

test('the trainer notices every gesture', async ({ page }) => {
  await page.goto(docs);
  const figure = page.locator('[data-live=trainer]');
  await figure.scrollIntoViewIfNeeded();
  await figure.locator('.flk-tile').first().click();
  await page.waitForTimeout(700);
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(700);
  await page.touchscreen.tap(195, 400);
  await page.touchscreen.tap(195, 400);
  await page.waitForTimeout(700);
  await page.touchscreen.tap(195, 400);
  await page.touchscreen.tap(195, 400);
  await page.waitForTimeout(700);
  await page
    .locator('.flk-viewer')
    .getByRole('button', { name: /details/i })
    .click();
  await page.waitForTimeout(700);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
  if (await page.locator('.flk-viewer').count()) await page.keyboard.press('Escape');
  await expect(page.locator('.flk-viewer')).toHaveCount(0);
  await expect(figure.locator('.score')).toHaveText('That’s all of them. You know the viewer now.');
});

test('search and colours answer right away', async ({ page }) => {
  await page.goto(docs);
  const search = page.locator('[data-live=search]');
  await search.scrollIntoViewIfNeeded();
  await search.getByRole('button', { name: 'gifs' }).click();
  await expect(search.locator('output')).toContainText('1 picture');
  await expect(search.locator('.flk-tile')).toHaveCount(1);
  const theme = page.locator('[data-live=theme]');
  await theme.scrollIntoViewIfNeeded();
  await theme.getByLabel('Accent', { exact: true }).fill('#00aa55');
  await expect(page.locator('[data-code=theme] code')).toContainText('--flk-accent: #00aa55;');
});

test('nothing is cut off on a small phone, and a link to a section lands on it', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto(`${docs}#styling`);
  await page.waitForTimeout(1200);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(
    0,
  );
  expect(await page.evaluate(() => visualViewport!.width)).toBe(320);
  const heading = (await page.locator('#styling h2').boundingBox())!;
  expect(heading.y).toBeGreaterThan(110);
  expect(heading.y).toBeLessThan(260);
  await expect(page.locator('.contents summary')).toHaveText('Styling');
});

test('on a phone the contents say where you are and take you anywhere', async ({ page }) => {
  await page.goto(docs);
  const bar = page.locator('.contents summary');
  await expect(bar).toHaveText('On this page');
  await expect(page.locator('.contents ol')).toBeHidden();
  await bar.tap();
  await page.getByRole('link', { name: 'Styling', exact: true }).tap();
  await expect(page.locator('.contents ol')).toBeHidden();
  await expect(bar).toHaveText('Styling');
  await expect(bar).toBeInViewport();
  // The heading isn't hidden under the bars.
  await expect
    .poll(async () => {
      const heading = (await page.locator('#styling h2').boundingBox())!;
      const above = (await page.locator('.contents').boundingBox())!;
      return heading.y - (above.y + above.height);
    })
    .toBeGreaterThan(0);
  await bar.tap();
  await page.touchscreen.tap(195, 820);
  await expect(page.locator('.contents ol')).toBeHidden();
});
