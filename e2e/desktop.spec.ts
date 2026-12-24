import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/examples/');
  await page.getByText('Album 2', { exact: true }).click();
});

test('works with only the keyboard', async ({ page }) => {
  await page.locator('.flk-tile[data-index="0"]').focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  const title = page.locator('.flk-title span');
  const first = await title.innerText();
  await page.keyboard.press('ArrowRight');
  await expect(title).not.toHaveText(first);
  await page.waitForTimeout(500);
  await page.keyboard.press('Escape');
  await expect(page.locator('.flk-viewer')).toHaveCount(0);
  await expect(page.locator('.flk-tile:focus')).toHaveCount(1);
});

test('mouse: box, Shift, and the wheel with Ctrl', async ({ page }) => {
  await page.mouse.move(100, 200);
  await page.mouse.down();
  await page.mouse.move(700, 500, { steps: 8 });
  await expect(page.locator('.flk-marquee')).toBeVisible();
  await page.mouse.up();
  expect(await page.locator('.flk-tile[aria-pressed=true]').count()).toBeGreaterThan(3);
  await page.getByText('Done').click();
  await page.locator('.flk-tile[data-index="1"]').click({ modifiers: ['Control'] });
  await page.locator('.flk-tile[data-index="4"]').click({ modifiers: ['Shift'] });
  await expect(page.locator('.flk-tile[aria-pressed=true]')).toHaveCount(4);
  await page.getByText('Done').click();
  const width = () =>
    page
      .locator('.flk-tile')
      .first()
      .evaluate((e) => e.clientWidth);
  const before = await width();
  await page.mouse.move(600, 400);
  await page.keyboard.down('Control');
  for (let i = 0; i < 6; i++) await page.mouse.wheel(0, -30);
  await page.keyboard.up('Control');
  await page.waitForTimeout(900);
  expect(await width()).toBeGreaterThan(before);
});

test('details open beside the picture', async ({ page }) => {
  await page.locator('.flk-tile[data-index="2"]').click();
  await page.waitForTimeout(500);
  await page.keyboard.press('i');
  await expect(page.locator('.flk-info')).toContainText('Picture 3');
  const info = (await page.locator('.flk-info').boundingBox())!;
  await page.waitForTimeout(500);
  const picture = (await page.locator('.flk-slide.flk-current').boundingBox())!;
  expect(picture.x + picture.width).toBeLessThan(info.x);
});

test('right-click offers the menu, for the whole selection when there is one', async ({ page }) => {
  await page.goto('/examples/?menu');
  await page.getByText('Album 2', { exact: true }).click();
  const tile = (index: number) => page.locator(`.flk-tile[data-index="${index}"]`);
  await tile(3).click({ button: 'right' });
  await page.waitForTimeout(300);
  await page.getByRole('menuitem', { name: 'Say 1' }).click();
  await expect(page).toHaveTitle('p4');
  await tile(1).click({ modifiers: ['Control'] });
  await tile(2).click({ modifiers: ['Control'] });
  await tile(2).click({ button: 'right' });
  await page.waitForTimeout(300);
  await page.getByRole('menuitem', { name: 'Say 2' }).click();
  await expect(page).toHaveTitle('p2,p3');
});

test('Ctrl and the wheel zoom in until a picture opens, and out until it is back', async ({ page }) => {
  await page.goto('/examples/');
  await page.getByText('Album 2', { exact: true }).click();
  await page.mouse.move(500, 400);
  await page.keyboard.down('Control');
  for (let i = 0; i < 40 && !(await page.locator('.flk-viewer').count()); i++) await page.mouse.wheel(0, -30);
  await expect(page.locator('.flk-viewer:not(.flk-moving)')).toBeVisible();
  await page.waitForTimeout(700);
  for (let i = 0; i < 40 && (await page.locator('.flk-viewer:not(.flk-moving)').count()); i++)
    await page.mouse.wheel(0, 30);
  for (let i = 0; i < 4; i++) await page.mouse.wheel(0, 30);
  await page.keyboard.up('Control');
  await expect(page.locator('.flk-viewer')).toHaveCount(0);
  await expect(page.locator('.flk-pinching, .flk-chosen, .flk-away')).toHaveCount(0);
});
