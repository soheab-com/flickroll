import { expect, type Page, test } from '@playwright/test';
import { touch } from './touch.js';

// The demo is the whole app, so this walks through all of it.
const at = (hash: string) => `/scratch/site/demo/${hash}`;
const home = '/scratch/site/';
const errors: string[] = [];
const sent: string[] = [];
test.beforeEach(({ page, baseURL }) => {
  errors.length = sent.length = 0;
  // It only ever fetches its own files. What people do stays in their browser.
  page.on('request', (request) => {
    const own = request.url().startsWith(`${baseURL}${home}`) || /^(blob|data):/.test(request.url());
    if (!own || request.method() !== 'GET' || request.postData()) sent.push(`${request.method()} ${request.url()}`);
  });
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
});
test.afterEach(() => {
  expect(errors).toEqual([]);
  expect(sent).toEqual([]);
});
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
  const tile = page.locator(`.flk-tile[data-index="${index}"]`);
  await expect(tile).toBeVisible();
  // The grid may just be drawing itself again.
  let box = await tile.boundingBox();
  while (!box) box = await tile.boundingBox();
  const from = [box.x + box.width / 2, box.y + box.height / 2] as const;
  await finger.down(from);
  await page.waitForTimeout(700);
  // It grows out of the picture, so what's in it moves at first.
  await expect(page.locator('.flk-menu')).toHaveCSS('scale', /^(1|none)$/);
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
        'Access',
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
      await hold(page, 0, 'Access');
      await page.waitForTimeout(500);
      await page.getByRole('switch', { name: 'Password' }).tap();
      await page.getByRole('button', { name: 'Save' }).tap();
      await expect(page.getByText('Type a password')).toBeVisible();
      await page.getByLabel('New password').fill('secret');
      await page.getByRole('button', { name: 'Save' }).tap();
      await expect(page.getByText('Saved', { exact: true })).toBeVisible();
      await expect(page.locator('.flk-tile[data-index="0"] .flk-badge')).toHaveCount(1);
      expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('secret"');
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
      await page.goto(at('#/manage/access'));
      await expect(page.getByRole('heading', { name: /^Password/ }).first()).toBeVisible();
    });

    test('the start page flicks, and opens what is tapped', async ({ page }) => {
      await start(page, look, true);
      await page.goto(home);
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
      await expect(page).toHaveURL(/\/demo\/#\/manage$/);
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
  await page.getByRole('button', { name: 'Listed: who sees Leaf season' }).tap();
  await page.getByRole('menuitemradio', { name: 'Hidden' }).tap();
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
  await page.goto(home);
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
  await page.getByRole('link', { name: 'Open the demo' }).tap();
  await expect(page.locator('.flk-header h1')).toHaveText('Library');
  await page.goBack();
  await expect(roll).toBeVisible();
  expect([await place(), await color()]).toEqual(before);
  await expect(page.getByRole('link', { name: 'GitHub' })).toHaveAttribute(
    'href',
    /github\.com\/soheab-com\/flickroll$/,
  );
});

test('Discord people and servers are chosen by their id', async ({ page }) => {
  await start(page, 'glass', true);
  await page.goto(at('#/manage'));
  await hold(page, 0, 'Access');
  await page.waitForTimeout(500);
  await page.getByRole('switch', { name: 'Discord people' }).tap();
  const field = page.getByLabel('Discord user ID');
  await field.fill('someone');
  await page.getByRole('button', { name: 'Add', exact: true }).tap();
  await expect(page.getByText('A user ID is a number')).toBeVisible();
  // Several at once, also as a mention.
  await field.fill('80351110224678912, <@82198898841029460>');
  await page.getByRole('button', { name: 'Add', exact: true }).tap();
  await expect(page.locator('.flk-lock-tag')).toHaveCount(2);
  await page.getByRole('button', { name: 'Remove 80351110224678912' }).tap();
  await page.getByRole('switch', { name: 'Discord server' }).tap();
  await page.getByRole('button', { name: 'Save' }).tap();
  await expect(page.getByText('Fill in the server ID')).toBeVisible();
  await page.getByLabel('Discord server ID').fill('197038439483310086');
  await page.getByRole('button', { name: 'All are needed' }).tap();
  await expect(page.locator('.outcome')).toHaveText('Asks for: 1 person on Discord and Discord server …0086.');
  await page.getByRole('button', { name: 'Save' }).tap();
  // It's all still there the next time.
  await page.reload();
  await page.waitForTimeout(700);
  await hold(page, 0, 'Access');
  await page.waitForTimeout(500);
  await expect(page.locator('.flk-lock-tag')).toHaveText('82198898841029460');
  await expect(page.getByLabel('Discord server ID')).toHaveValue('197038439483310086');
  await expect(page.getByRole('button', { name: 'All are needed' })).toHaveAttribute('aria-pressed', 'true');
});

test('a link only file is left out of its album and opens with its own link', async ({ page }) => {
  await start(page, 'glass', true);
  const inAlbum = async () => {
    await page.goto(at('#/albums/coast'));
    await expect(page.locator('.lede')).toBeVisible();
    return page.locator('.lede').innerText();
  };
  expect(await inAlbum()).toContain('19 pictures');
  await page.goto(at('#/manage'));
  await expect(page.locator('.flk-tile').first()).toHaveAttribute('aria-label', 'harbour-01.jpeg');
  await hold(page, 0, 'Access');
  await page.waitForTimeout(500);
  await page.getByRole('switch', { name: 'Link only' }).tap();
  const link = async () => (await page.locator('.own').innerText()).replace(/^.*#/, '#');
  const first = await link();
  expect(first).toMatch(/^#\/f\/[\w-]{22}$/);
  await page.getByRole('button', { name: 'Save' }).tap();
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  expect(await inAlbum()).toContain('18 pictures');
  // Guessing its name does not work, its link does.
  await page.goto(at('#/open/coast-01'));
  await expect(page.getByText('This link doesn’t work')).toBeVisible();
  await page.goto(at(first));
  await expect(page.locator('.flk-viewer')).toHaveCount(1);
  await expect(page.locator('.pagehead h1')).toHaveText('harbour-01.jpeg');
  // A new link ends the old one.
  await page.goto(at('#/manage/access'));
  await page.getByRole('button', { name: 'Change who can open harbour-01.jpeg' }).tap();
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: 'New link' }).tap();
  const second = await link();
  expect(second).not.toBe(first);
  await page.getByRole('button', { name: 'Save' }).tap();
  await page.waitForTimeout(600);
  await page.goto(at(first));
  await expect(page.getByText('This link doesn’t work')).toBeVisible();
  await page.goto(at(second));
  await expect(page.locator('.flk-viewer')).toHaveCount(1);
});

test('an album can be link only too, and a locked file in an album shows nothing of itself', async ({ page }) => {
  await start(page, 'glass', true);
  await page.goto(at('#/albums/coast'));
  const shut = page.locator('.flk-tile[aria-label="Locked"]');
  await expect(shut).toHaveCount(1);
  await shut.scrollIntoViewIfNeeded();
  await shut.tap();
  await expect(page.getByText('This file is locked')).toBeVisible();
  await page.getByLabel('Password').fill('anything');
  await page.getByRole('button', { name: 'Open' }).tap();
  await expect(page.locator('.flk-viewer')).toHaveCount(1);
  await page.goto(at('#/manage/public'));
  await page.getByRole('button', { name: 'Listed: who sees Leaf season' }).tap();
  await page.getByRole('menuitemradio', { name: 'Link only' }).tap();
  const token = await page.evaluate(() => JSON.parse(localStorage.getItem('flickroll-demo:store')!).secrets.autumn);
  await page.goto(at('#/albums/autumn'));
  await expect(page.getByText('This link doesn’t work')).toBeVisible();
  await page.goto(at(`#/a/${token}`));
  await expect(page.locator('.lede')).toContainText('11 pictures');
});

test('two browsers never see each other', async ({ browser, page, baseURL }) => {
  await start(page, 'glass');
  await page.goto(at('#/manage'));
  await hold(page, 1, 'Favourite');
  await expect(page.getByText('Added to favourites')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('flickroll-demo:marks'))).toContain('"fav":true');
  const other = await browser.newContext({ baseURL: baseURL! });
  const visitor = await other.newPage();
  await visitor.goto(at('#/manage'));
  await expect(visitor.locator('.flk-tile').first()).toBeVisible();
  expect(await visitor.evaluate(() => localStorage.getItem('flickroll-demo:marks'))).toBeNull();
  await other.close();
});

test('old links to the demo still work', async ({ page }) => {
  await page.goto(`${home}#/manage/stats`);
  await expect(page).toHaveURL(/\/demo\/#\/manage\/stats$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Stats');
});

test('a reload puts back the picture and the sheet on it, right where they were', async ({ page }) => {
  await start(page, 'glass');
  await page.goto(at('#/manage'));
  const tops = () =>
    page
      .locator('.lg-sheet')
      .evaluateAll((sheets) => sheets.map((sheet) => [sheet.ariaLabel, Math.round(sheet.getBoundingClientRect().top)]));
  await page.locator('.flk-tile[data-index="2"]').tap();
  await expect(page.locator('.flk-viewer')).toBeVisible();
  await page.waitForTimeout(700);
  await page.locator('.flk-viewer').getByRole('button', { name: 'Share' }).tap();
  await page.waitForTimeout(900);
  const before = await tops();
  expect(before).toHaveLength(1);
  const title = await page.locator('.flk-title span').innerText();
  await page.reload();
  await expect(page.locator('.lg-sheet')).toHaveCount(1);
  await expect(page.locator('.flk-title span')).toHaveText(title);
  expect(await tops()).toEqual(before);
  await expect(page.locator('.lg-sheet').getByText('Copy link')).toBeInViewport();
  await page.keyboard.press('Escape');
  await expect(page.locator('.lg-sheet')).toHaveCount(0);
  await expect(page.locator('.flk-viewer')).toBeVisible();
  await page.reload();
  await expect(page.locator('.flk-viewer')).toBeVisible();
  await expect(page.locator('.lg-sheet')).toHaveCount(0);

  // Only where it was open.
  await page.goto(at('#/manage/settings'));
  await page.reload();
  await expect(page.locator('.lg-sheet')).toHaveCount(0);
});

for (const look of ['material', 'glass'] as const)
  test(`${look}: pictures are added after a look at them, with their options`, async ({ page }) => {
    await start(page, look, true);
    await page.goto(at('#/manage'));
    const count = page.locator('.flk-header p');
    const pick = async (files: string[]) => {
      const chooser = page.waitForEvent('filechooser');
      await page.locator('.nav-host').getByRole('button', { name: 'Upload' }).tap();
      await (await chooser).setFiles(files);
      await page.waitForTimeout(600);
    };
    await pick(['site/icon-180.png', 'site/social.jpg']);
    await expect(page.getByRole('heading', { name: /^Upload 2 pictures/ })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.lg-sheet')).toHaveCount(0);
    await expect(count).toHaveText('54 items');

    await pick(['site/icon-180.png', 'site/social.jpg']);
    await page.getByRole('button', { name: 'Leave out social.jpg' }).tap();
    await page.getByLabel('Name', { exact: true }).fill('<b>Icon</b>');
    await page.getByRole('button', { name: 'Leaf season' }).tap();
    await page.getByRole('dialog').getByRole('button', { name: 'Locked' }).tap();
    await page.getByRole('switch', { name: 'My own devices' }).tap();
    await expect(page.locator('.outcome')).toHaveText('Asks for: Own devices.');
    await page.getByRole('button', { name: /^Upload 1 picture/ }).tap();
    await expect(count).toHaveText('55 items');
    const tile = page.locator('.flk-tile[data-index="0"]');
    await expect(tile).toHaveAttribute('aria-label', '<b>Icon</b>.png');
    await expect(tile.locator('.flk-badge')).toHaveCount(1);
  });

test('a lock with a name is used for several files, and changes everywhere at once', async ({ page }) => {
  await start(page, 'material');
  await page.goto(at('#/manage/locks'));
  await page.getByRole('button', { name: 'New lock' }).tap();
  await page.getByLabel('Name').fill('<i>Family</i>');
  await page.getByRole('switch', { name: 'Password' }).tap();
  await page.getByRole('button', { name: 'Save' }).tap();
  await expect(page.getByText('Type a password')).toBeVisible();
  await page.getByLabel('New password').fill('sesame');
  await page.getByRole('button', { name: 'Save' }).tap();
  await expect(page.locator('.row', { hasText: '<i>Family</i>' })).toContainText('Password. Not used yet');
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('sesame');

  await page.goto(at('#/manage'));
  for (const index of [0, 1]) {
    await hold(page, index, 'Access');
    await page.waitForTimeout(500);
    await page.getByRole('button', { name: '<i>Family</i>' }).tap();
    await expect(page.locator('.outcome')).toHaveText('Asks for: <i>Family</i>.');
    await page.getByRole('button', { name: 'Save' }).tap();
    await expect(page.getByText('Saved', { exact: true })).toBeVisible();
    await page.waitForTimeout(500);
  }
  await page.goto(at('#/manage/locks'));
  await page.locator('.row', { hasText: 'Family' }).tap();
  await page.getByLabel('Name').fill('Friends');
  await page.getByRole('button', { name: 'Save' }).tap();
  await expect(page.locator('.row', { hasText: 'Friends' })).toContainText('2 files');
  await page.goto(at('#/manage/access'));
  await expect(page.getByRole('heading', { name: /^Friends/ })).toBeVisible();
});

test('the archive: out of the library, but its link works', async ({ page }) => {
  await start(page, 'glass', true);
  await page.goto(at('#/manage'));
  const count = page.locator('.flk-header p');
  await expect(count).toHaveText('54 items');
  const name = await page.locator('.flk-tile[data-index="0"]').getAttribute('aria-label');
  await hold(page, 0, 'Archive');
  await expect(count).toHaveText('53 items');
  await expect(page.getByText('Archived', { exact: true })).toBeVisible();
  // From the viewer the next one comes in.
  await page.locator('.flk-tile[data-index="0"]').tap();
  await page.waitForTimeout(700);
  const next = await page.locator('.flk-title span').innerText();
  await page.locator('.flk-tools').getByRole('button', { name: 'More' }).tap();
  await page.getByRole('menuitem', { name: 'Archive' }).tap();
  await expect(page.locator('.flk-title span')).not.toHaveText(next);

  await page.goto(at('#/manage/archive'));
  await expect(page.locator('.flk-tile')).toHaveCount(2);
  const id = await page.evaluate(() => {
    const marks = JSON.parse(localStorage.getItem('flickroll-demo:marks')!);
    return Object.keys(marks).find((key) => marks[key].archived)!;
  });
  await page.goto(at(`#/open/${id}`));
  await expect(page.locator('.flk-viewer')).toBeVisible();
  await page.goto(at('#/manage/archive'));
  await hold(page, 0, 'Back to library');
  await hold(page, 0, 'Back to library');
  await expect(page.getByText('Nothing in the archive')).toBeVisible();
  await page.goto(at('#/manage'));
  await expect(count).toHaveText('54 items');
  await expect(page.locator('.flk-tile[data-index="0"]')).toHaveAttribute('aria-label', name!);
});

test('downloads can be turned off for a file', async ({ page }) => {
  await start(page, 'glass', true);
  await page.goto(at('#/open/coast-01'));
  const button = page.locator('.flk-tools').getByRole('button', { name: 'Download' });
  await expect(button).toBeVisible();
  await page.goto(at('#/manage'));
  await hold(page, 0, 'Access');
  await page.waitForTimeout(500);
  await page.getByRole('switch', { name: 'Allow downloads' }).tap();
  await page.getByRole('button', { name: 'Save' }).tap();
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  // Not in your own menus either.
  const tile = page.locator('.flk-tile[data-index="0"]');
  const inMenu = (name: string) => page.getByRole('menuitem', { name, exact: true });
  const box = (await tile.boundingBox())!;
  const finger = await touch(page);
  await finger.down([box.x + box.width / 2, box.y + box.height / 2]);
  await page.waitForTimeout(700);
  await finger.up();
  await expect(inMenu('Copy link')).toBeVisible();
  await expect(inMenu('Download')).toHaveCount(0);
  await page.touchscreen.tap(4, 4);
  await expect(inMenu('Copy link')).toHaveCount(0);
  await page.waitForTimeout(600);
  await tile.tap();
  await page.locator('.flk-viewer').getByRole('button', { name: 'More' }).tap();
  await expect(inMenu('Copy link')).toBeVisible();
  await expect(inMenu('Download')).toHaveCount(0);
  // Unless it's only meant for visitors.
  await page.goto(at('#/manage/settings'));
  await page.getByRole('switch', { name: 'Only hide Download for visitors' }).tap();
  await page.goto(at('#/manage'));
  await hold(page, 0, 'Download');
  await page.goto(at('#/open/coast-01'));
  await expect(page.locator('.flk-viewer')).toBeVisible();
  await expect(button).toBeHidden();
  await page.goto(at('#/open/coast-02'));
  await expect(button).toBeVisible();
});

test('the picker stays part of the page until the pictures are there, and dropping them works too', async ({
  page,
}) => {
  await start(page, 'glass', true);
  await page.goto(at('#/manage'));
  const input = page.locator('body > input[type=file]');
  const chooser = page.waitForEvent('filechooser');
  await page.locator('.nav-host').getByRole('button', { name: 'Upload' }).tap();
  const picker = await chooser;
  await expect(input).toHaveCount(1);
  await picker.setFiles(['site/icon-180.png']);
  await expect(page.getByRole('heading', { name: /^Upload 1 picture/ })).toBeVisible();
  await expect(input).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('.lg-sheet')).toHaveCount(0);

  const drop = (name: string, type: string) =>
    page.evaluate(
      ([name, type]) => {
        const dataTransfer = new DataTransfer();
        dataTransfer.items.add(new File(['x'], name!, { type }));
        document.body.dispatchEvent(new DragEvent('drop', { dataTransfer, bubbles: true, cancelable: true }));
      },
      [name, type],
    );
  await drop('notes.txt', 'text/plain');
  await expect(page.getByText('Only pictures can be added here')).toBeVisible();
  await drop('sea.png', 'image/png');
  await expect(page.getByRole('heading', { name: /^Upload 1 picture/ })).toBeVisible();
});

test('an album can be made while adding, and gets the cover you choose', async ({ page }) => {
  await start(page, 'glass', true);
  await page.goto(at('#/manage'));
  const chooser = page.waitForEvent('filechooser');
  await page.locator('.nav-host').getByRole('button', { name: 'Upload' }).tap();
  await (await chooser).setFiles(['site/icon-180.png', 'site/social.jpg']);
  await page.waitForTimeout(600);
  await page.getByRole('button', { name: 'New album' }).tap();
  // Without a name nothing happens yet.
  await page.getByRole('button', { name: /^Upload 2 pictures/ }).tap();
  await expect(page.getByLabel('Name of the new album')).toBeFocused();
  await page.getByLabel('Name of the new album').fill('<u>Brand</u>');
  await page.getByRole('button', { name: /^Upload 2 pictures/ }).tap();
  await expect(page.locator('.flk-header p')).toHaveText('56 items');
  await page.goto(at('#/manage/album/coast'));
  await expect(page.locator('.flk-header h1')).toHaveText('Down the coast');
  const cover = async () => {
    await page.goto(at('#/manage/collections'));
    await expect(page.getByRole('link', { name: '<u>Brand</u> 2 files' })).toHaveCount(1);
    return page.locator('.card img').first().getAttribute('src');
  };
  const before = await cover();
  await page.goto(at('#/manage/album/coast'));
  await hold(page, 3, 'Use as cover');
  await expect(page.getByText('This is the cover of Down the coast now')).toBeVisible();
  expect(await cover()).not.toBe(before);
});

test('tapping a button twice does it once, and Undo still brings back what was there', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await start(page, 'glass', true);
  await page.goto(at('#/manage'));
  const count = page.locator('.flk-header p');
  const closed = () => expect(page.locator('.lg-sheet')).toHaveCount(0);
  const chooser = page.waitForEvent('filechooser');
  await page.locator('.nav-host').getByRole('button', { name: 'Upload' }).tap();
  await (await chooser).setFiles(['site/icon-180.png']);
  await page.waitForTimeout(600);
  await page.getByRole('button', { name: /^Upload 1 picture/ }).dblclick();
  await expect(page.getByText(/^1 picture added/)).toBeVisible();
  await page.waitForTimeout(600);
  await expect(count).toHaveText('55 items');

  const badge = page.locator('.flk-tile[data-index="0"] .flk-badge');
  await expect(badge).toHaveCount(0);
  await hold(page, 0, 'Access');
  await page.waitForTimeout(500);
  await page.getByRole('switch', { name: 'My own devices' }).tap();
  await page.getByRole('button', { name: 'Save' }).dblclick();
  await closed();
  await expect(badge).toHaveCount(1);
  await page.getByRole('button', { name: 'Undo' }).tap();
  await expect(badge).toHaveCount(0);

  const inAlbum = async () => {
    await page.goto(at('#/manage/collections'));
    const card = await page.locator('.card', { hasText: 'Leaf season' }).innerText();
    await page.goto(at('#/manage'));
    return card;
  };
  const before = await inAlbum();
  await hold(page, 0, 'Add to album');
  await page.waitForTimeout(500);
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /Leaf season/ })
    .dblclick();
  await closed();
  await page.getByRole('button', { name: 'Undo' }).tap();
  expect(await inAlbum()).toBe(before);

  const links = page.locator('main').getByText('Down the coast');
  await page.goto(at('#/manage/links'));
  // One that is there from the start.
  await expect(links).toHaveCount(1);
  await page.goto(at('#/albums/coast'));
  await page.getByRole('button', { name: 'Share' }).tap();
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: /^Private link/ }).dblclick();
  await closed();
  await page.goto(at('#/manage/links'));
  await expect(links).toHaveCount(2);
});

test('the status bar takes the colour under it, and nothing colours the bottom', async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem('flickroll-demo:look', JSON.stringify({ look: 'material', edges: 'color' })),
  );
  await page.goto(at('#/manage'));
  await expect(page.locator('.flk-tile').first()).toBeVisible();
  const edge = page.locator('.flk-edge');
  await expect(edge).toHaveCount(1);
  await expect(edge).toBeHidden();
  await page.evaluate(() => scrollTo(0, 700));
  await expect(edge).toBeVisible();
  // What Safari does: it asks what is on top there, whether it can be pressed or not.
  const found = await page.evaluate(() => {
    const strip = document.querySelector<HTMLElement>('.flk-edge')!;
    const [header, box] = [document.querySelector<HTMLElement>('.flk-header')!, strip.getBoundingClientRect()];
    for (const element of [strip, header]) element.style.pointerEvents = 'auto';
    const above = document.elementFromPoint(innerWidth / 2, 3) === strip;
    const color = getComputedStyle(strip).backgroundColor;
    scrollTo(0, 0);
    return { above, color, top: box.top, height: box.height };
  });
  expect(found).toMatchObject({ above: true, top: 0, height: 11 });
  expect(found.color).toMatch(/^rgb\(/);
  await expect(edge).toBeHidden();
});

test('a sheet follows the glass slider and the accent', async ({ page }) => {
  await start(page, 'glass');
  await page.goto(at('#/manage/settings'));
  await page.getByRole('button', { name: /Appearance/ }).tap();
  const sheet = page.getByRole('dialog');
  const glass = () => sheet.evaluate((element) => getComputedStyle(element).backgroundColor);
  const slide = (value: number) => sheet.getByLabel('Glass tint').fill(String(value));
  await slide(0);
  await expect(sheet).toHaveCSS('backdrop-filter', /blur\(12px\)/);
  await slide(100);
  await expect(sheet).toHaveCSS('backdrop-filter', /blur\(26px\)/);
  await sheet.getByRole('button', { name: 'orange' }).tap();
  await page.waitForTimeout(400);
  const orange = await glass();
  await sheet.getByRole('button', { name: 'blue' }).tap();
  await expect.poll(glass).not.toBe(orange);
});

test('the bar follows the glass slider', async ({ page }) => {
  await start(page, 'glass');
  await page.goto(at('#/manage/settings'));
  const tint = () => page.locator('.nav-host nav').evaluate((nav) => nav.style.getPropertyValue('--lg-nav-tint'));
  await page.getByRole('button', { name: /Appearance/ }).tap();
  for (const [value, wanted] of [
    [0, 0.18],
    [100, 0.92],
  ] as const) {
    await page.getByRole('dialog').getByLabel('Glass tint').fill(String(value));
    await expect.poll(async () => Number(await tint())).toBeCloseTo(wanted);
  }
});

test('where a browser bends copies, the pictures under the bar have one right on top of them', async ({ browser }) => {
  // The navbar only knows from its name that this isn't Safari.
  const context = await browser.newContext({ userAgent: 'Safari/605.1.15', hasTouch: true });
  const page = await context.newPage();
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'userAgentData', { value: undefined }));
  await start(page, 'glass');
  await page.goto(at('#/manage'));
  await expect(page.locator('.flk-tile').first()).toBeVisible();
  await expect(page.locator('.lg-navbar__refraction-frost').first().locator('img').first()).toBeAttached();
  for (const y of [170, 700, 760, 240]) {
    const missing = await page.evaluate(async (y) => {
      scrollTo(0, y);
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      const bar = document.querySelector('.nav-host nav')!.getBoundingClientRect();
      const copies = [...document.querySelector('.lg-navbar__refraction-frost')!.children].map((copy) =>
        copy.getBoundingClientRect(),
      );
      return [...document.querySelectorAll('.flk-grid .flk-tile')]
        .map((tile) => tile.getBoundingClientRect())
        .filter((box) => box.bottom > bar.top && box.top < bar.bottom && box.right > bar.left && box.left < bar.right)
        .filter((box) => !copies.some(({ left, top }) => Math.abs(left - box.left) < 1 && Math.abs(top - box.top) < 1))
        .length;
    }, y);
    expect(missing, `at ${y}`).toBe(0);
  }
  await context.close();
});
