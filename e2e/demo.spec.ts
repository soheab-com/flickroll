import { expect, type Page, test } from '@playwright/test';
import { touch } from './touch.js';

// The demo is the whole app, so this walks through all of it.
const at = (hash: string) => `/scratch/demo/index.html${hash}`;
const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
});
test.afterEach(() => expect(errors).toEqual([]));
async function start(page: Page, look: 'glass' | 'material', iphone = false) {
  await page.addInitScript(
    ([look, iphone]) => {
      if (!localStorage.getItem('flickroll-demo:look'))
        localStorage.setItem('flickroll-demo:look', JSON.stringify({ look }));
      if (!iphone) return;
      Object.defineProperty(Navigator.prototype, 'vibrate', { value: undefined });
      Object.defineProperty(HTMLInputElement.prototype, 'switch', { value: true, writable: true });
    },
    [look, iphone] as const,
  );
}
async function hold(page: Page, index: number, choice: string) {
  const finger = await touch(page);
  const box = (await page.locator(`.flk-tile[data-index="${index}"]`).boundingBox())!;
  const from = [box.x + box.width / 2, box.y + box.height / 2] as const;
  await finger.down(from);
  await page.waitForTimeout(700);
  const item = (await page.getByRole('menuitem', { name: choice, exact: true }).boundingBox())!;
  await finger.move([from], [[item.x + 60, item.y + item.height / 2]], 10);
  await finger.up();
}

for (const look of ['glass', 'material'] as const)
  test.describe(look, () => {
    test('every page opens from Collections and goes back', async ({ page }) => {
      await start(page, look, true);
      await page.goto(at('#/manage/collections'));
      for (const name of [
        'Locks',
        'Share links',
        'Public albums',
        'Stats',
        'Activity',
        'Duplicates',
        'Trash',
        'Settings',
      ]) {
        await page.locator('.row', { hasText: name }).tap();
        await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
        // Nothing sticks out sideways.
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
        await page.getByRole('link', { name: 'Collections' }).tap();
        await expect(page.getByRole('heading', { level: 1 })).toHaveText('Collections');
      }
      // On the picture, in one tap.
      await page.locator('.card .pic').nth(1).tap();
      await expect(page.locator('.flk-header h1')).toHaveText('Leaf season');
    });

    test('delete asks first, the trash gives it back', async ({ page }) => {
      await start(page, look, true);
      await page.goto(at('#/manage'));
      const count = page.locator('.flk-header p');
      await expect(count).toHaveText('54 items');
      await hold(page, 1, 'Delete');
      await expect(page.getByText('in the trash for 30 days')).toBeVisible();
      await page.waitForTimeout(300);
      await page.getByRole('menuitem', { name: 'Delete', exact: true }).tap();
      await expect(count).toHaveText('53 items');
      await page.goto(at('#/manage/trash'));
      await expect(page.locator('.flk-tile')).toHaveCount(1);
      await hold(page, 0, 'Put back');
      await expect(page.getByText('The trash is empty')).toBeVisible();
      await page.goto(at('#/manage'));
      await expect(count).toHaveText('54 items');
    });

    test('the menu of a picture does what it says', async ({ page }) => {
      await start(page, look, true);
      await page.goto(at('#/manage'));
      await hold(page, 0, 'Lock');
      await page.waitForTimeout(500);
      await page.getByRole('button', { name: 'Lock file' }).tap();
      await expect(page.getByText('File locked')).toBeVisible();
      await expect(page.locator('.flk-tile[data-index="0"] .flk-badge')).toHaveCount(1);
      await page.waitForTimeout(500);
      await hold(page, 1, 'Add to album');
      await page.waitForTimeout(500);
      await page.getByLabel('Name of a new album').fill('<b>Mine</b>');
      await page.getByRole('button', { name: 'Make', exact: true }).tap();
      await expect(page.getByText('Added to <b>Mine</b>')).toBeVisible();
      await page.waitForTimeout(500);
      await hold(page, 2, 'Select');
      await expect(page.locator('.flk-header p')).toHaveText('1 selected');
      await page.getByRole('button', { name: 'Done' }).tap();
      await page.goto(at('#/manage/collections'));
      await expect(page.locator('.card b').last()).toHaveText('<b>Mine</b>');
      await page.goto(at('#/manage/locks'));
      await expect(page.getByRole('heading', { name: 'Password' })).toBeVisible();
    });

    test('the start page flicks, and opens what is tapped', async ({ page }) => {
      await start(page, look, true);
      await page.goto(at(''));
      const top = page.locator('.start-top');
      const color = () => top.evaluate((element) => element.style.getPropertyValue('--shade'));
      const before = await color();
      const finger = await touch(page);
      await finger.swipe([330, 200], [40, 200], 8, 12);
      await expect.poll(color).not.toBe(before);
      await expect(page.locator('.start-top h1')).toBeVisible();
      await page.waitForTimeout(900);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
      await page.touchscreen.tap(195, 200);
      await expect(page.locator('.flk-viewer')).toHaveCount(1);
      await expect(page).toHaveURL(/#\/manage$/);
    });
  });

test('settings and share links are kept', async ({ page }) => {
  await start(page, 'glass');
  await page.goto(at('#/manage/settings'));
  await page.getByRole('switch', { name: 'Ask before deleting' }).tap();
  await page.goto(at('#/manage'));
  await hold(page, 1, 'Delete');
  await expect(page.locator('.flk-header p')).toHaveText('53 items');
  await page.goto(at('#/manage/links'));
  await expect(page.locator('.row')).toHaveCount(3);
  await page.getByRole('button', { name: 'Stop the link to guide.pdf' }).tap();
  await page.reload();
  await expect(page.locator('.row')).toHaveCount(2);
  await page.goto(at('#/manage/public'));
  await page.getByRole('switch', { name: 'Show Leaf season' }).tap();
  await page.getByRole('link', { name: 'View' }).tap();
  await expect(page.locator('.stack a')).toHaveCount(2);
});

test('the roll keeps its place and colour through a reload, from the first frame', async ({ page }) => {
  await start(page, 'glass', true);
  // The colour at the top of the screen in every frame.
  await page.addInitScript(() => {
    const seen = new Set<string>();
    Object.assign(window, { seen });
    const look = () => {
      const top = document.querySelector('.start-top') ?? document.body;
      if (top) seen.add(getComputedStyle(top).backgroundColor);
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await page.goto(at(''));
  const roll = page.locator('.start-roll');
  await expect(roll).toBeVisible();
  const finger = await touch(page);
  await finger.swipe([330, 200], [40, 200], 8, 12);
  await page.waitForTimeout(1500);
  const place = () => roll.evaluate((element) => Math.round(element.scrollLeft));
  const color = () => page.locator('.start-top').evaluate((element) => getComputedStyle(element).backgroundColor);
  const before = [await place(), await color()];
  expect(before[0]).toBeGreaterThan(100);
  await page.reload();
  await page.waitForTimeout(900);
  expect([await place(), await color()]).toEqual(before);
  expect(await page.evaluate(() => [...(window as unknown as { seen: Set<string> }).seen])).toEqual([before[1]]);
  // Also after a visit to the library.
  await page.getByRole('link', { name: 'Open the library' }).tap();
  await expect(page.locator('.flk-header h1')).toHaveText('Library');
  await page.goBack();
  await expect(roll).toBeVisible();
  expect([await place(), await color()]).toEqual(before);
  await expect(page.getByRole('link', { name: 'GitHub' })).toHaveAttribute(
    'href',
    /github\.com\/soheab-com\/flickroll$/,
  );
});
