import { expect, test } from '@playwright/test';
import { touch } from './touch.js';

test.beforeEach(async ({ page }) => {
  await page.goto('/examples/?menu');
  await page.getByText('Album 2', { exact: true }).tap();
});

test('holding a picture opens its menu, and the finger can slide on to a choice', async ({ page }) => {
  const finger = await touch(page);
  const at = async (index: number) => {
    const box = (await page.locator(`.flk-tile[data-index="${index}"]`).boundingBox())!;
    return [box.x + box.width / 2, box.y + box.height / 2] as const;
  };
  await finger.down(await at(4));
  await page.waitForTimeout(520);
  await expect(page.locator('.flk-lifted')).toHaveCount(1);
  const lifted = (await page.locator('.flk-lifted').boundingBox())!;
  expect(Math.abs(lifted.x + lifted.width / 2 - 195)).toBeLessThan(3);
  await finger.up();
  await page.waitForTimeout(300);
  await expect(page.locator('.flk-viewer')).toHaveCount(0);
  await page.getByRole('menuitem', { name: 'Say 1' }).tap();
  await expect(page).toHaveTitle('p5');
  await expect(page.locator('.flk-lifted, .flk-lifting')).toHaveCount(0);

  // In one go: hold, slide to the choice, let go. To the right too, where it could be taken for going back.
  await page.evaluate(() => {
    document.title = '';
  });
  const from = await at(3);
  await finger.down(from);
  await page.waitForTimeout(650);
  const choice = (await page.getByRole('menuitem', { name: 'Say 1' }).boundingBox())!;
  const to = [choice.x + choice.width - 20, choice.y + choice.height / 2] as const;
  await finger.move([from], [to], 12);
  await expect(page.locator('.flk-aimed')).toHaveCount(1);
  await finger.up();
  await expect(page).toHaveTitle('p4');
  await expect(page.locator('.flk-menu.flk-shown')).toHaveCount(0);

  // Letting go next to the menu closes it, and chooses nothing.
  await page.waitForTimeout(500);
  await finger.down(from);
  await page.waitForTimeout(650);
  await finger.move([from], [[380, 800]], 8);
  await finger.up();
  await expect(page.locator('.flk-menu.flk-shown')).toHaveCount(0);
  await expect(page.locator('.flk-lifted, .flk-lifting')).toHaveCount(0);
  await expect(page).toHaveTitle('p4');
  await expect(page.locator('.flk-grid')).toHaveCount(1);
});

test('holding in the viewer opens the menu, swiping still works', async ({ page }) => {
  await page.locator('.flk-tile').nth(2).tap();
  await page.waitForTimeout(700);
  const finger = await touch(page);
  await finger.down([200, 400]);
  await page.waitForTimeout(700);
  const choice = (await page.getByRole('menuitem', { name: 'Say this' }).boundingBox())!;
  await finger.move([[200, 400]], [[choice.x + 40, choice.y + choice.height / 2]]);
  await finger.up();
  await expect(page).toHaveTitle('p3');
  await page.waitForTimeout(500);
  await finger.swipe([330, 400], [70, 400]);
  await expect(page.locator('.flk-title span')).toHaveText('4 of 240');
});

test('a favourite fills its heart, also in the grid', async ({ page }) => {
  await page.locator('.flk-tile').nth(2).tap();
  await page.waitForTimeout(700);
  const heart = page.getByRole('button', { name: 'Favourite' });
  await expect(heart).toHaveAttribute('aria-pressed', 'false');
  await heart.tap();
  await expect(heart).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('ArrowRight');
  await expect(heart).toHaveAttribute('aria-pressed', 'false');
  await page.waitForTimeout(500);
  await page.keyboard.press('f');
  await expect(heart).toHaveAttribute('aria-pressed', 'true');
  await page.locator('.flk-close').tap();
  await expect(page.locator('.flk-viewer')).toHaveCount(0);
  await expect(page.locator('.flk-tile .loved')).toHaveCount(2);
});

test('every choice can be seen and tapped, also over a bar at the bottom', async ({ page }) => {
  await page.evaluate(() => {
    const bar = document.createElement('nav');
    bar.style.cssText = 'position:fixed;z-index:900;inset:auto 0 0;height:120px;background:red';
    document.body.append(bar);
  });
  const finger = await touch(page);
  // From the top of the screen to the bottom.
  for (const spot of [
    [60, 200],
    [200, 420],
    [330, 640],
    [60, 700],
  ] as const) {
    await finger.down(spot);
    await page.waitForTimeout(650);
    await finger.up();
    await expect(page.locator('.flk-menu.flk-shown')).toHaveCount(1);
    await page.waitForTimeout(400);
    const hidden = await page.locator('.flk-menu.flk-shown .flk-menu-item').evaluateAll(
      (choices) =>
        choices.filter((choice) => {
          const { left, right, top, bottom } = choice.getBoundingClientRect();
          return ![top + 4, bottom - 4].every((y) =>
            [left + 14, right - 14].every((x) => choice.contains(document.elementFromPoint(x, y))),
          );
        }).length,
    );
    expect(hidden).toBe(0);
    await page.keyboard.press('Escape');
    await page.touchscreen.tap(5, 5);
    await page.waitForTimeout(400);
  }
});

test('a menu that opens under the finger picks nothing when it lifts', async ({ page }) => {
  // So low that the menu has to lie over the picture.
  await page.setViewportSize({ width: 375, height: 300 });
  await page.waitForTimeout(300);
  const finger = await touch(page);
  for (const y of [120, 150, 180, 210, 240]) {
    await finger.down([60, y]);
    await page.waitForTimeout(650);
    await finger.up();
    await page.waitForTimeout(300);
    await expect(page.locator('.flk-menu.flk-shown')).toHaveCount(1);
    await page.touchscreen.tap(370, 5);
    await page.waitForTimeout(400);
    await expect(page.locator('.flk-menu.flk-shown, .flk-viewer')).toHaveCount(0);
  }
});

test('a choice can ask a question from the same picture', async ({ page }) => {
  await page.goto('/examples/?menu&ask');
  await page.getByText('Album 2', { exact: true }).tap();
  const count = page.locator('.flk-tile[data-index="4"]');
  await expect(count).toHaveAttribute('aria-label', 'Picture 5');
  const finger = await touch(page);
  const box = (await count.boundingBox())!;
  const from = [box.x + box.width / 2, box.y + box.height / 2] as const;
  for (const answer of ['Cancel', 'Delete']) {
    await finger.down(from);
    await page.waitForTimeout(650);
    const choice = (await page.getByRole('menuitem', { name: 'Remove' }).boundingBox())!;
    await finger.move([from], [[choice.x + 50, choice.y + choice.height / 2]], 10);
    await finger.up();
    await expect(page.getByText('Really?')).toBeVisible();
    await page.waitForTimeout(400);
    await page.getByRole('menuitem', { name: answer }).tap();
    await expect(page.locator('.flk-menu.flk-shown')).toHaveCount(0);
    await expect(count).toHaveAttribute('aria-label', answer === 'Cancel' ? 'Picture 5' : 'Picture 6');
    await expect(page.locator('.flk-lifted, .flk-lifting')).toHaveCount(0);
    await page.waitForTimeout(400);
  }
});

test('new items wait for the finger that holds a picture', async ({ page }) => {
  await page.goto('/examples/?menu&n=60');
  await page.getByText('Album 2', { exact: true }).tap();
  const finger = await touch(page);
  const box = (await page.locator('.flk-tile[data-index="1"]').boundingBox())!;
  const from = [box.x + box.width / 2, box.y + box.height / 2] as const;
  await finger.down(from);
  await page.waitForTimeout(150);
  // Something was uploaded or deleted elsewhere in the meantime.
  const set = () =>
    page.evaluate(() => {
      const { grid } = (window as unknown as { demo: { grid: { items: object[]; setItems(items: object[]): void } } })
        .demo;
      grid.setItems(grid.items.slice(1));
      return grid.items.length;
    });
  expect(await set()).toBe(60);
  await page.waitForTimeout(500);
  const item = (await page.getByRole('menuitem').first().boundingBox())!;
  await finger.move([from], [[item.x + 40, item.y + item.height / 2]]);
  await finger.up();
  await expect(page.locator('.flk-menu.flk-shown')).toHaveCount(0);
  await expect
    .poll(() =>
      page.evaluate(() => (window as unknown as { demo: { grid: { items: object[] } } }).demo.grid.items.length),
    )
    .toBe(59);
});
