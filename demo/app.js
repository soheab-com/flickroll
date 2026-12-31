import {
  confirmFrom,
  edgeColor,
  icons,
  keepPlace,
  listenForTaps,
  matchesQuery,
  mountBackGesture,
  mountGrid,
  mountHeader,
  openMenu,
  openViewer,
  pageColor,
  readQuery,
  recallPlace,
  setThemeColor,
  snapshot,
  tick,
  watchUnder,
} from '../src/index.js';
import { mountGate } from '../src/locks/index.js';
import { accessSheet, lockSheet, secret } from './access.js';
import { addAlbum, albums, bytes, filters, live, log, mark, photo, save, sorts, store, there } from './data.js';
import { who } from './locks.js';
import { BENDS, change, isDark, look, onLook, palettes, schemeVars, sheetLook, spring, usePhoto } from './look.js';
import { pages } from './pages.js';
import { el, esc, fitTitle, icon, once, toast, wide } from './ui.js';
import { onlyPictures, pickFiles, uploadSheet } from './upload.js';
import { mountLiquidGlassNavbar } from './vendor/navbar/index.js';
import { bendEdge, mountLiquidGlassSheet } from './vendor/sheet/index.js';

const page = document.getElementById('page');
const state = {
  unlocked: sessionStorage.getItem('flickroll-demo:unlocked') === '1',
  grid: null,
  viewer: null,
  bar: null,
  stack: [],
  routed: null,
};
const placeName = () => `flickroll-demo:place${location.hash}`;
const theme = () => {
  const s = spring();
  return {
    look: look.look,
    gap: look.look === 'material' ? 4 : 2,
    spring: { response: s.response, dampingRatio: s.damping },
    ...detailsGlass(),
  };
};
/** The details below a picture are the same glass as the sheets, with some of the picture under it to show that. */
function detailsGlass() {
  if (!sheetLook().clear) return {};
  let edge = null;
  let still = 0;
  return {
    infoUnder: 46,
    onInfo(panel, open) {
      clearTimeout(still);
      if (!open) {
        edge?.destroy();
        edge = null;
        return;
      }
      edge?.hide();
      still = setTimeout(() => {
        if (edge) edge.refresh();
        else
          edge = bendEdge(panel, {
            style: BENDS[look.effect],
            blur: sheetLook().blur,
            // No deeper than the bit of picture under it, or that would bend out of sight.
            depth: 56,
            text: look.bendText,
          });
      }, 90);
    },
  };
}
const long = (d) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const titles = new Set();
const retitle = () => {
  for (const t of titles) t.isConnected ? fitTitle(t, t.dataset.text) : titles.delete(t);
};
function title(text) {
  const t = el('<h1 class="title"><span></span></h1>');
  t.dataset.text = t.firstChild.textContent = text;
  titles.add(t);
  return t;
}

// Safari paints its bars in the colour of the page itself. On an album that is the top of the cover, so the picture
// seems to go on behind the clock. The page on top of it keeps its own background.
let cover = null;
function paintPage() {
  const color = cover && look.edges !== 'plain' ? cover : '';
  for (const e of [document.documentElement, document.body]) e.style.backgroundColor = color;
  if (color) setThemeColor(color);
  else if (!state.header) setThemeColor(pageColor());
}
listenForTaps();
document.addEventListener('click', (e) => {
  if (
    e.target.closest(
      '.pill, .main, .second, .seg button, .swatches button, .looks button, .stars button, .dock button, .side-link, .card, .row:is(button, a)',
    )
  )
    tick();
});

const address = (f) => new URL(f.video ?? f.gif ?? f.url ?? f.src, location.href).href;
async function copy(text, said) {
  try {
    await navigator.clipboard.writeText(text);
    toast(said);
  } catch {
    toast('This browser did not allow copying');
  }
}
/** What to send someone: its own link, the page that asks for the lock, or just the file. */
const pageLink = (hash) => new URL(`#/${hash}`, location.href).href;
const linkTo = (f) => (f.secret ? pageLink(`f/${f.secret}`) : f.lock || f.shut ? pageLink(`open/${f.id}`) : address(f));
const copyLinks = (list) =>
  copy(list.map(linkTo).join('\n'), list.length === 1 ? 'Link copied' : `${list.length} links copied`);
const mayDownload = (f) => f.downloads !== false;
/** In your own menus, where Settings can keep it. */
const mineToDownload = (f) => store.prefs.keepDownload || mayDownload(f);
/** One after the other: browsers drop downloads that start at the same moment. */
async function download(list) {
  for (const f of list) {
    const a = document.createElement('a');
    a.href = address(f);
    a.download =
      f.name.replace(/\.\w+$/, '') +
      (address(f).startsWith('blob:') ? (f.name.match(/\.\w+$/)?.[0] ?? '') : (address(f).match(/\.\w+$/)?.[0] ?? ''));
    a.click();
    await new Promise((done) => setTimeout(done, 300));
  }
}

// Sheets. What is open comes back after a reload: `about` is what it takes to open it again.
const OPEN = 'flickroll-demo:open';
const trail = new Map();
let returning = null;
function putBack() {
  let was = null;
  try {
    was = JSON.parse(sessionStorage.getItem(OPEN));
  } catch {
    /* not kept */
  }
  if (was?.at !== location.hash) return;
  for (const about of was.sheets) {
    const files = (about.files ?? []).map((id) => there().find((f) => f.id === id)).filter(Boolean);
    if (files.length !== (about.files ?? []).length) continue;
    returning = about;
    if (about.name === 'look') lookSheet();
    if (about.name === 'facts') details(files[0]);
    if (about.name === 'access') access(files);
    if (about.name === 'album') albumSheet(files);
    if (about.name === 'share') share(files.length ? files : null, about.called);
  }
  returning = null;
}
function keepOpen() {
  const sheets = [...trail]
    .filter(([s]) => s.isOpen)
    .map(([s, about]) => ({
      ...about,
      detent: s.detent,
      scroll: s.element.querySelector('.lg-sheet__body').scrollTop,
    }));
  try {
    sessionStorage.setItem(OPEN, JSON.stringify({ at: location.hash, sheets }));
  } catch {
    /* full */
  }
}
addEventListener('pagehide', keepOpen);
// Phones may drop a page that is out of sight without another word.
document.addEventListener('visibilitychange', () => document.hidden && keepOpen());
const ids = (files) => files.map((f) => f.id);
const sheets = new Set();
/** The same for every sheet. It keeps more tint by itself where text would get hard to read. */
function sheetGlass() {
  const material = look.look === 'material';
  const { face, clear, blur } = sheetLook();
  return {
    theme: isDark() ? 'dark' : 'light',
    transparency: clear,
    background: face,
    rim: !material,
    // Its edge bends the page behind it, like the bar does.
    refraction: material ? false : BENDS[look.effect],
    refractionText: look.bendText,
    blur,
    colors: { accent: 'var(--accent)', text: 'var(--ink)' },
  };
}
function sheet(label, content, detents = ['fit'], about = null) {
  const material = look.look === 'material';
  const made = mountLiquidGlassSheet({
    ...(returning && { open: 'instant', initial: returning.detent }),
    onClose: () => {
      sheets.delete(made);
      trail.delete(made);
      setTimeout(() => made.destroy(), 0);
    },
    label,
    content,
    detents,
    stops: 'detents',
    wide: { from: 900, layout: 'card', width: '460px' },
    glass: sheetGlass(),
    springs: material ? { open: { response: 0.32, dampingRatio: 0.8 } } : undefined,
  });
  sheets.add(made);
  if (about) trail.set(made, about);
  if (returning) made.element.querySelector('.lg-sheet__body').scrollTop = returning.scroll;
  return made;
}
function facts(f, manage) {
  const rows = [
    ['Name', f.name],
    ['Date', long(f.date)],
    !f.paper && ['Dimensions', `${f.w} × ${f.h}`],
    ['Size', f.size],
    manage && ['Views', f.views.toLocaleString('en-GB')],
    manage && ['Album', f.album ?? 'None'],
    manage && ['Who can open it', who(f)],
  ].filter(Boolean);
  const stars = manage
    ? `<div class="stars" role="group" aria-label="Rating">${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-n="${n}" aria-pressed="${f.stars >= n}" aria-label="${n} star${n > 1 ? 's' : ''}">${icons.star}</button>`).join('')}</div>`
    : '';
  const box = el(
    `<div class="pane"><h2>Details</h2>${stars}<dl class="facts">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl><button class="second" type="button">${icon('link')}Copy link</button></div>`,
  );
  box.querySelector('.second').onclick = () => copyLinks([f]);
  // The star that is already the last one takes the rating away again.
  box.querySelector('.stars')?.addEventListener('click', (e) => {
    const n = +e.target.closest('button')?.dataset.n;
    if (!n) return;
    mark(f, { stars: f.stars === n ? 0 : n });
    for (const b of box.querySelectorAll('.stars button')) b.setAttribute('aria-pressed', f.stars >= +b.dataset.n);
    state.changed?.();
  });
  return box;
}
const details = (f) => sheet('Details', facts(f, true), ['medium', 'large'], { name: 'facts', files: [f.id] });
const access = (files, done) => accessSheet(files, { sheet, copy, linkTo, done, changed: () => state.changed?.() });
function albumSheet(files, done) {
  const box =
    el(`<div class="pane"><h2>Add to album</h2><div class="list">${albums.map((a) => `<button class="row" type="button" data-slug="${a.slug}"><img src="${a.cover.small}" alt="" width="40" height="40" style="border-radius:9px;object-fit:cover;background:${a.cover.c}"><span class="grow"><span></span><small>${a.files.length} files</small></span></button>`).join('')}</div>
    <form class="inline"><input class="field" placeholder="New album" aria-label="Name of a new album" maxlength="40" required enterkeyhint="done"><button class="main">Make</button></form></div>`);
  // Names people type go in as text.
  for (const row of box.querySelectorAll('[data-slug]'))
    row.querySelector('.grow > span').textContent = albums.find((a) => a.slug === row.dataset.slug).title;
  const s = sheet('Add to album', box, ['fit'], { name: 'album', files: ids(files) });
  const put = once(async (album) => {
    const before = files.map((f) => f.album);
    for (const f of files) mark(f, { album: album.title });
    await s.close();
    log('folder', `${files.length === 1 ? files[0].name : `${files.length} files`} went into ${album.title}`);
    toast(`Added to ${album.title}`, () => {
      files.forEach((f, i) => {
        mark(f, { album: before[i] });
      });
      state.changed?.();
    });
    done?.();
    state.changed?.();
  });
  box.querySelector('.list').onclick = (e) => {
    const row = e.target.closest('.row');
    if (row) void put(albums.find((a) => a.slug === row.dataset.slug));
  };
  box.querySelector('form').onsubmit = (e) => {
    e.preventDefault();
    const name = box.querySelector('.field').value.trim();
    if (name) void put(albums.find((a) => a.title === name) ?? addAlbum(name));
  };
}
function lookSheet() {
  const draw = () => {
    const m = look.look === 'material',
      names = palettes[look.look],
      current = look[look.look];
    const seg = (key, options) =>
      `<div class="seg" role="group">${options.map(([v, l]) => `<button type="button" data-set="${key}:${v}" aria-pressed="${look[key] === v}">${l}</button>`).join('')}</div>`;
    return el(`<div class="pane"><h2>Appearance</h2>
      <div class="looks"><button type="button" data-set="look:glass" aria-pressed="${!m}"><div class="mini g"></div>Liquid Glass</button><button type="button" data-set="look:material" aria-pressed="${m}"><div class="mini m"></div>Material Expressive</button></div>
      ${seg('mode', [
        ['light', 'Light'],
        ['dark', 'Dark'],
        ['system', 'Automatic'],
      ])}
      <div class="opt"><b>Colour</b><div class="swatches">${Object.entries(names)
        .map(
          ([k, v]) =>
            `<button type="button" class="${k === 'photos' ? 'photo' : ''}" data-set="${look.look}:${k}" aria-pressed="${k === current}" aria-label="${k === 'photos' ? v : k}" style="--a:${Array.isArray(v) ? v[isDark() ? 1 : 0] : v}"></button>`,
        )
        .join('')}</div></div>
      ${
        m
          ? `<div class="opt"><b>Palette style</b>${seg('variant', [
              ['tonal', 'Soft'],
              ['vibrant', 'Vibrant'],
              ['expressive', 'Expressive'],
            ])}</div><div class="opt"><b>Letter roundness</b><input type="range" min="0" max="100" value="${look.round}" data-range="round" aria-label="Letter roundness"></div><div class="list"><label class="row"><span class="grow">Shaped album covers<small>Cookies, clovers and suns</small></span><input class="switch" type="checkbox" switch role="switch" ${look.shapes ? 'checked' : ''} data-check="shapes"></label></div>`
          : `<div class="opt"><b>Glass</b><input type="range" min="0" max="100" value="${look.clarity}" data-range="clarity" aria-label="Glass tint"><div class="ends"><span>Clear</span><span>Tinted</span></div></div><div class="opt"><b>Glass effect</b>${seg(
              'effect',
              [
                ['sharp', 'Sharp edge'],
                ['soft', 'Soft edge'],
                ['full', 'Full bend'],
              ],
            )}</div>${look.effect !== 'sharp' || look.edges === 'plain' ? '' : `<div class="list"><label class="row"><span class="grow">Bend text<small>Words curve into the edge of sheets too</small></span><input class="switch" type="checkbox" switch role="switch" ${look.bendText ? 'checked' : ''} data-check="bendText"></label></div>`}`
      }
      <div class="opt"><b>${m ? 'Status bar while scrolling' : 'Status bar and sheets'}</b>${seg('edges', [
        ['blur', 'Blur'],
        ['color', 'Colour'],
        ['plain', 'Plain'],
      ])}</div>
      <div class="list"><label class="row"><span class="grow">Haptics<small>A small tick when you tap something</small></span><input class="switch" type="checkbox" switch role="switch" ${look.haptics ? 'checked' : ''} data-check="haptics"></label></div>
      <div class="opt"><b>Movement</b>${seg('motion', [
        ['lively', m ? 'Bouncy' : 'Smooth'],
        ['calm', m ? 'Calm' : 'Quick'],
      ])}</div></div>`);
  };
  let box = draw();
  const s = sheet('Appearance', () => box, wide() ? ['fit'] : ['medium', 'large'], { name: 'look' });
  function set(next, redraw) {
    change(next);
    if (redraw) {
      box = draw();
      wire();
      s.update();
    }
    s.setOptions({ glass: sheetGlass() });
  }
  function wire() {
    box.onclick = (e) => {
      const b = e.target.closest('[data-set]');
      if (b) {
        const [k, v] = b.dataset.set.split(':');
        set({ [k]: v }, true);
      }
    };
    box.oninput = (e) => {
      const r = e.target;
      if (r.dataset.range) set({ [r.dataset.range]: +r.value });
      if (r.dataset.check) set({ [r.dataset.check]: r.checked });
    };
  }
  wire();
}
function share(what, name = what?.name) {
  const list = [what].flat().filter(Boolean),
    links = list.length ? list.map(linkTo).join('\n') : location.href;
  const called = name ?? (list.length === 1 ? list[0].name : `${list.length} files`);
  const box = el(
    `<div class="pane"><h2>Share</h2><div class="list"><button class="row" type="button" data-do="copy">${icon('link')}<span class="grow">Copy link<small>Opens for anyone who passes the lock</small></span></button><button class="row" type="button" data-do="private">${icon('key-round')}<span class="grow">Private link<small>Skips the lock. Ends after a week or 10 visits</small></span></button>${navigator.share ? `<button class="row" type="button" data-do="send">${icon('share')}<span class="grow">Send with…<small>The share menu of your device</small></span></button>` : ''}</div></div>`,
  );
  const s = sheet('Share', box, ['fit'], { name: 'share', files: ids(list), called });
  box.querySelector('.list').onclick = once(async (e) => {
    const act = e.target.closest('.row')?.dataset.do;
    if (act === 'send') return void navigator.share({ title: called, url: links.split('\n')[0] }).catch(() => {});
    if (act === 'copy') await copy(links, 'Link copied');
    if (act === 'private') {
      store.links.unshift({ id: crypto.randomUUID(), what: called, ends: Date.now() + 7 * 864e5, opens: 0, most: 10 });
      save();
      log('link', `A private link to ${called} was made`);
      await copy(links, 'Private link copied. It is under Share links');
    }
    if (act) await s.close();
  });
}

// The bottom bar of the manager, in each look's own form
const tabs = [
  ['library', 'images', 'Library', '#/manage'],
  ['collections', 'folder', 'Collections', '#/manage/collections'],
  ['search', 'search', 'Search', null],
];
const bulk = [
  ['share', 'share', 'Share'],
  ['fav', 'heart', 'Like'],
  ['album', 'folder', 'Album'],
  ['lock', 'lock', 'Access'],
  ['delete', 'trash-2', 'Delete'],
];
/** The same slider as all other glass. */
const barGlass = () => ({
  transparency: Math.round(82 - look.clarity * 0.74),
  background: 'var(--glass-face)',
  glass: {
    blur: 3 + look.clarity * 0.2,
    // The same three effects as on the sheets.
    frostedRim: look.effect !== 'sharp',
    bend: look.effect === 'full' ? 2 : 1,
  },
});
function bottomBar(current, on) {
  const host = el('<div class="nav-host"></div>');
  let picked = 0,
    bar = null,
    act = () => {};
  const under = watchUnder(
    () => host.querySelector('nav'),
    () => bar?.refreshRefraction({ keep: true }),
  );
  const own = { 'trash-2': icons.bin, heart: icons.heart };
  const glyph = (n) =>
    own[n]
      ? own[n].replace('<svg ', '<svg data-navbar-icon ')
      : icon(n).replace('<svg class="i"', '<svg data-navbar-icon');
  function draw() {
    bar?.destroy();
    bar = null;
    if (look.look === 'glass') {
      host.innerHTML = `<nav aria-label="Main"><div data-navbar-section>${tabs
        .slice(0, 2)
        .map(
          ([k, i, l]) =>
            `<button type="button" data-k="${k}" ${k === current ? 'aria-current="page"' : ''}>${glyph(i)}<span data-navbar-label>${l}</span></button>`,
        )
        .join(
          '',
        )}</div><div data-navbar-section><button type="button" data-navbar-action data-k="search" aria-label="Search">${glyph('search')}</button><button type="button" data-navbar-action data-k="add" aria-label="Upload">${glyph('plus')}</button></div></nav>`;
      bar = mountLiquidGlassNavbar(host.firstChild, {
        position: 'bottom',
        onSelect: (b) => {
          tick();
          on(b.dataset.k);
        },
        onAction: (b) => {
          tick();
          if (b.dataset.k === 'add') upload();
          else if (b.dataset.k) on(b.dataset.k);
          else act(b.dataset.act, b);
        },
        ...barGlass(),
        // Safari can't bend the live page, so the rim there bends copies of the pictures under it.
        refractionArea: 'rim',
        refractionSources: under.tiles,
        refractionCopy: under.copy,
        colors: { selected: 'var(--accent)' },
        animations: { tap: true },
        contrast: false,
      });
    } else
      host.innerHTML = `<div class="dock"><div class="set" role="toolbar"></div><button class="fab" type="button" aria-label="Upload">${icon('plus')}</button></div>`;
    paint(true);
  }
  function paint(fresh) {
    host.classList.toggle('busy', picked > 0);
    if (look.look === 'glass') {
      if (picked && !bar.contextActive)
        bar.showContextActions(
          bulk.map(([k, i, l]) =>
            el(
              `<button type="button" data-navbar-action data-act="${k}">${glyph(i)}<span data-navbar-label>${l}</span></button>`,
            ),
          ),
          { label: 'Selected files' },
        );
      if (!picked && bar.contextActive) bar.hideContextActions();
    } else {
      const set = host.querySelector('.set'),
        mode = picked ? 'bulk' : 'tabs';
      if (fresh || set.dataset.mode !== mode) {
        set.dataset.mode = mode;
        set.innerHTML = picked
          ? bulk
              .map(
                ([k, i, l]) =>
                  `<button type="button" data-act="${k}" aria-label="${l}">${own[i] ? own[i].replace('<svg ', '<svg class="i" ') : icon(i)}</button>`,
              )
              .join('')
          : tabs
              .map(
                ([k, i, l]) =>
                  `<button type="button" data-k="${k}" ${k === current ? 'aria-current="page"' : ''} aria-label="${l}">${icon(i)}<span><i>${l}</i></span></button>`,
              )
              .join('');
        host.querySelector('.fab').hidden = !!picked;
      }
    }
  }
  host.addEventListener('click', (e) => {
    if (look.look === 'glass') return;
    const b = e.target.closest('button');
    if (!b) return;
    if (b.classList.contains('fab')) upload();
    else if (b.dataset.act) act(b.dataset.act, b);
    else on(b.dataset.k);
  });
  draw();
  onLook(() => {
    if (!host.isConnected) return;
    if (host.dataset.drawn !== look.look) {
      host.dataset.drawn = look.look;
      draw();
    } else if (bar) {
      const { transparency, glass } = barGlass();
      bar.setTransparency(transparency);
      bar.setGlass(glass);
    }
  });
  host.dataset.drawn = look.look;
  return {
    host,
    pick(n, f) {
      picked = n;
      act = f;
      paint();
    },
    destroy() {
      under.destroy();
      bar?.destroy();
      host.remove();
    },
  };
}
/** Nothing is added before the button in the sheet. */
const askUpload = (files) =>
  uploadSheet(files, {
    sheet,
    album: albums.find((a) => location.hash === `#/manage/album/${a.slug}`)?.title,
    done() {
      if (state.changed) state.changed();
      else location.hash = '#/manage';
    },
  });
const upload = () => pickFiles(askUpload);
const dropping = (e) => location.hash.startsWith('#/manage') && e.dataTransfer?.types.includes('Files');
addEventListener('dragover', (e) => {
  if (!dropping(e)) return;
  e.preventDefault();
  document.body.classList.add('dropping');
});
addEventListener('dragleave', (e) => !e.relatedTarget && document.body.classList.remove('dropping'));
addEventListener('drop', (e) => {
  if (!dropping(e)) return;
  e.preventDefault();
  document.body.classList.remove('dropping');
  onlyPictures([...e.dataTransfer.files], askUpload);
});

export const amount = (list) => {
  const mb = list.reduce((sum, f) => sum + bytes(f), 0) / 1024 ** 2;
  return mb > 1000 ? `${(mb / 1024).toFixed(1)} GB` : mb < 1 ? `${Math.ceil(mb * 1024)} KB` : `${Math.round(mb)} MB`;
};
function sidebar(current) {
  const link = (href, i, l, n, k) =>
    `<a class="side-link" href="${href}" ${k === current ? 'aria-current="page"' : ''}>${icon(i)}${l}${n ? `<span class="n">${n}</span>` : ''}</a>`;
  const s =
    el(`<aside class="sidebar" data-flickroll-fixed><nav aria-label="Main">${link('#/manage', 'images', 'Library', live().length, 'library')}${link('#/manage/collections', 'folder', 'Collections', '', 'collections')}
    <h2>Albums</h2>${albums.map((a) => `<a class="side-link" href="#/manage/album/${a.slug}" ${current === a.slug ? 'aria-current="page"' : ''}><img class="thumb" src="${a.cover.small}" alt=""><span class="name"></span>${a.locked ? icon('lock') : ''}</a>`).join('')}
    <h2>Manage</h2>${pages.map((p) => link(`#/manage/${p.id}`, p.icon, p.title, p.count?.(), p.id)).join('')}</nav>
    <div class="storage">${amount(live())} in ${live().length} files<div class="meter"><i></i></div></div></aside>`);
  s.querySelectorAll('.name').forEach((name, i) => {
    name.textContent = albums[i].title;
  });
  return s;
}

// Pages
function managePage(kind) {
  const album = albums.find((a) => a.slug === kind),
    source = album ? () => album.files : live;
  const root = el('<div class="manage"><main></main></div>');
  const main = root.firstChild;
  const round = (name, label, act) => {
    const b = el(`<button class="flk-round" type="button" aria-label="${label}">${icon(name)}</button>`);
    b.onclick = act;
    return b;
  };
  const select = el('<button class="pill glass text" type="button">Select</button>');
  root.prepend(sidebar(album ? kind : 'library'));
  page.replaceChildren(root);
  const bar = bottomBar('library', (k) => {
    if (k === 'search') find();
    else location.hash = k === 'library' ? '#/manage' : '#/manage/collections';
  });
  document.body.append(bar.host);
  state.bar = bar;
  let chosen = [];
  const leave = () => grid.select(false);
  // A change can move a picture out of the filters that are on. In the viewer that waits until it closes.
  let changed = false;
  const apply = () => {
    changed = false;
    state.files = source().map((f) => photo(f));
    header.filters.setItems(state.files);
  };
  state.changed = () => {
    if (state.viewer?.isOpen) changed = true;
    else apply();
  };
  const bin = () =>
    [...document.querySelectorAll('.side-link, .nav-host [data-k=collections]')].find(
      (e) =>
        e.getClientRects().length &&
        /Trash|Collections/.test(e.textContent + e.ariaLabel) &&
        (e.dataset.k || e.textContent.includes('Trash')),
    );
  const menu = (list, tile) => {
    const all = list.every((f) => f.fav),
      n = list.length,
      quiet = { closes: true };
    return [
      {
        many: false,
        choices: [
          ...(tile && !grid.selecting
            ? [{ label: 'Select', icon: icon('check'), ...quiet, pick: () => grid.setSelected([list[0].id]) }]
            : []),
          { label: all ? 'Remove favourite' : 'Favourite', icon: icons.heart, ...quiet, pick: () => actions.fav(list) },
          { label: 'Add to album', icon: icon('folder'), ...quiet, pick: () => actions.album(list) },
          { label: 'Access', icon: icon('lock'), ...quiet, pick: () => actions.lock(list) },
          { label: 'Archive', icon: icon('archive'), ...quiet, pick: () => actions.archive(list) },
          ...(album && n === 1 && !list[0].paper
            ? [{ label: 'Use as cover', icon: icon('image'), ...quiet, pick: () => actions.cover(list[0]) }]
            : []),
          { label: 'Copy link', icon: icon('link'), ...quiet, pick: () => copyLinks(list) },
          ...(list.some(mineToDownload)
            ? [
                {
                  label: 'Download',
                  icon: icon('download'),
                  ...quiet,
                  pick: () => download(list.filter(mineToDownload)),
                },
              ]
            : []),
        ],
      },
      {
        many: false,
        choices: [
          {
            label: n === 1 ? 'Delete' : `Delete ${n} files`,
            icon: icons.bin,
            danger: true,
            ...quiet,
            pick: () =>
              setTimeout(
                () =>
                  actions.delete(
                    list,
                    tile ? null : state.viewer,
                    tile ?? document.querySelector('.flk-tools .flk-end button'),
                    tile && 'beside',
                  ),
                60,
              ),
          },
        ],
      },
    ];
  };
  const actions = {
    fav: (f) => {
      const list = [f].flat(),
        on = !list.every((x) => x.fav);
      for (const x of list) mark(x, { fav: on });
      grid.redraw(list.map((x) => x.id));
      state.viewer?.isOpen && state.viewer.refresh();
      if (list.length > 1 || !state.viewer?.isOpen) toast(on ? 'Added to favourites' : 'Removed from favourites');
      state.changed();
    },
    share: (f) => share(f),
    info: details,
    album: (f) => albumSheet([f].flat(), leave),
    lock: (f) => access([f].flat(), leave),
    download: (f) => download([f].flat()),
    cover(f) {
      const before = store.covers[album.slug];
      const set = (id) => {
        store.covers = { ...store.covers, [album.slug]: id };
        save();
        const side = document.querySelector('.side-link[aria-current=page] .thumb');
        if (side) side.src = album.cover.small;
      };
      set(f.id);
      toast(`This is the cover of ${album.title} now`, () => set(before));
    },
    /** Out of the library and albums. Its own link keeps working. */
    archive(list) {
      for (const x of list) mark(x, { archived: Date.now() });
      log('archive', `${list.length === 1 ? list[0].name : `${list.length} files`} went to the archive`);
      leave();
      // The one on screen goes away too, so the viewer moves on.
      apply();
      if (state.viewer?.isOpen) state.viewer.sync();
      toast(list.length === 1 ? 'Archived' : `${list.length} files archived`, () => {
        for (const x of list) mark(x, { archived: null });
        apply();
        if (state.viewer?.isOpen) state.viewer.sync(list[0].id);
      });
    },
    more: (f, v, b) =>
      openMenu(b, 'More', look.look, () => [
        {
          many: true,
          choices: [
            ...(mineToDownload(f)
              ? [{ label: 'Download', icon: icon('download'), closes: true, pick: () => download([f]) }]
              : []),
            { label: 'Copy link', icon: icon('link'), closes: true, pick: () => copyLinks([f]) },
            { label: 'Archive', icon: icon('archive'), closes: true, pick: () => actions.archive([f]) },
            ...(v.canFloat || f.video
              ? [
                  {
                    label: 'Picture in picture',
                    icon: icon('images'),
                    closes: true,
                    pick: async () => {
                      if (!(await v.float())) toast('This browser cannot float this');
                    },
                  },
                ]
              : []),
          ],
        },
      ]),
    delete: async (f, v, b, spot) => {
      const gone = [f].flat(),
        n = gone.length,
        ids = new Set(gone.map((x) => x.id));
      if (
        !n ||
        (store.prefs.confirm &&
          !(
            b &&
            (await confirmFrom(b, {
              spot,
              look: look.look,
              action: n === 1 ? 'Delete' : `Delete ${n} files`,
              message: `${n === 1 ? 'It stays' : 'They stay'} in the trash for 30 days, and ${n === 1 ? 'its link stops' : 'their links stop'} working right away.`,
            }))
          ))
      )
        return;
      const commit = () => {
        for (const x of gone) mark(x, { gone: Date.now() });
        log('trash-2', `${n === 1 ? gone[0].name : `${n} files`} went to the trash`);
        apply();
      };
      if (v) await (v.remove === undefined ? null : v.remove(commit, b));
      else {
        await grid.toss(ids, spot ? (bin() ?? b) : b);
        leave();
        commit();
      }
      toast(n === 1 ? 'Moved to trash' : `${n} files moved to trash`, () => {
        for (const x of gone) mark(x, { gone: null });
        apply();
        if (state.viewer?.isOpen) state.viewer.sync(gone[0].id);
      });
    },
  };
  const all = source().map((f) => photo(f));
  const tool = (id, name, label, place) => ({
    id,
    label,
    icon: icon(name),
    place,
    run: (f, v, b) => actions[id](f, v, b),
  });
  const foot = el(`<div class="foot"><b>${all.length} files</b>${amount(all)} stored</div>`);
  const place = state.fresh ? recallPlace(placeName()) : null;
  const show = (index, instant = false) => {
    state.viewer = openViewer(grid, {
      ...theme(),
      index,
      instant,
      onIndex: (_, f) => keeper.opened(f.id),
      onClose: () => {
        keeper.opened(null);
        if (changed) setTimeout(apply);
      },
      menu: (f) => menu([f]),
      infoOpen: store.prefs.details,
      zoomToClose: store.prefs.zoomOut,
      pullToClose: store.prefs.pull,
      swipeToClose: store.prefs.ends,
      autoplay: store.prefs.autoplay,
      filmstrip: store.prefs.strip,
      float: true,
      onCapture: (blob, f) => {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = f.name.replace(/\.\w+$/, '-frame.png');
        a.click();
        toast('Frame saved');
      },
      title: (f) => ({
        title: f.name,
        detail: f.date.toLocaleDateString('en-GB', {
          day: 'numeric',
          month: 'long',
          ...(f.date.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }),
          hour: '2-digit',
          minute: '2-digit',
        }),
      }),
      info: (f) => facts(f, true),
      actions: [
        tool('share', 'share', 'Share', 'start'),
        { ...tool('fav', 'check', 'Favourite', 'middle'), icon: icons.heart, on: (f) => f.fav, key: 'f' },
        tool('album', 'folder', 'Add to album', 'middle'),
        tool('lock', 'lock', 'Access', 'middle'),
        tool('more', 'ellipsis', 'More', 'middle'),
        { ...tool('delete', 'trash-2', 'Delete', 'end'), icon: icons.bin, key: 'Delete' },
      ],
    });
  };
  const header = mountHeader(main, {
    ...(place && { state: place.filters, sort: place.sort }),
    title: album?.title ?? 'Library',
    items: all,
    filters: album ? filters.filter((f) => !['album', 'loose'].includes(f.id)) : filters,
    sorts,
    look: look.look,
    edges: look.edges,
    locale: 'en-GB',
    menu: () => [
      {
        title: 'View as',
        many: false,
        choices: [
          ['square', 'Squares'],
          ['whole', 'Whole pictures'],
        ].map(([id, label]) => ({ label, on: grid.shape === id, pick: () => grid.setShape(id) })),
      },
    ],
    actions: [round('plus', 'Upload', upload), select],
    onChange: (list) => {
      state.keeper?.save();
      grid.setItems(list);
      foot.innerHTML = list.length
        ? `<b>${list.length} files</b>`
        : '<b>Nothing fits</b>Turn a filter off, or search for something else.';
      if (scrollY > 200) scrollTo({ top: 0 });
    },
  });
  state.header = header;
  const grid = mountGrid(main, {
    ...theme(),
    items: header.items,
    ...(place && { step: place.step, shape: place.shape }),
    dates: store.prefs.dates && { locale: 'en-GB' },
    zoomToOpen: store.prefs.zoomIn,
    selectable: true,
    menu,
    label: 'Files',
    onView: (list) => header.view(list),
    onOpen: (index) => show(index),
    onSelect: ({ selecting, items }) => {
      chosen = items;
      select.textContent = selecting ? 'Done' : 'Select';
      select.classList.toggle('on', selecting);
      bar.pick(selecting ? chosen.length : 0, (a, b) => actions[a](chosen, null, b));
      header.setStatus(selecting ? (chosen.length ? `${chosen.length} selected` : 'Swipe across to select') : null);
    },
  });
  state.grid = grid;
  main.append(foot);
  select.onclick = () => grid.select(!grid.selecting);
  // Searching in a sentence
  const ideas = [
    'videos over 2 mb',
    'red boat at sea',
    'favourites from last month',
    'blue pictures in autumn',
    '5 stars',
    'gif rabbit',
  ];
  const field = el(
    `<div class="find" hidden><label class="search glass">${icon('search')}<input type="search" placeholder="Try “favourites from last month”" aria-label="Search" enterkeyhint="search"><button type="button" aria-label="Close search">${icon('x')}</button></label><div class="understood"></div></div>`,
  );
  header.below.append(field);
  const input = field.querySelector('input'),
    told = field.querySelector('.understood');
  const names = (state) =>
    Object.entries(state).flatMap(([id, on]) => {
      const f = filters.find((x) => x.id === id);
      return f.options ? f.options.filter((o) => on.includes(o.id)).map((o) => o.label) : [f.label];
    });
  function search() {
    const q = readQuery(input.value, filters);
    const parts = [...names(q.state), q.date?.label, q.size?.label, q.length?.label].filter(Boolean);
    told.innerHTML = input.value.trim()
      ? parts.map((p) => `<span class="got">${esc(p)}</span>`).join('') +
        (q.words.length ? '<span class="got word"></span>' : '')
      : ideas.map((i) => `<button type="button" class="got idea">${i}</button>`).join('');
    if (told.querySelector('.word'))
      told.querySelector('.word').textContent = `“${q.words.join(' ')}” in the picture or name`;
    header.filters.narrow(
      input.value.trim()
        ? (f) =>
            matchesQuery(f, q, {
              text: (x) => `${x.name} ${x.album ?? ''} ${x.seen}`,
              bytes,
              seconds: (x) => x.seconds,
            })
        : null,
      q.state,
    );
  }
  function find() {
    field.hidden = false;
    scrollTo({ top: 0 });
    input.focus({ preventScroll: true });
    search();
  }
  if (place?.more) {
    field.hidden = false;
    input.value = place.more;
    search();
    header.filters.set(place.filters ?? {});
  }
  const keeper = keepPlace({ name: placeName(), grid, header, more: () => (field.hidden ? '' : input.value) }, place);
  state.keeper = keeper;
  const wanted = state.wantsOpen ?? place?.open;
  const opened = wanted ? grid.items.findIndex((f) => f.id === wanted) : -1;
  if (opened >= 0) show(opened, !state.wantsOpen);
  state.wantsOpen = null;
  if (state.wantsFilter) {
    header.filters.set(state.wantsFilter);
    state.wantsFilter = null;
  }
  input.oninput = () => {
    search();
    keeper.save();
  };
  input.onkeydown = (e) => {
    if (e.key === 'Enter') input.blur();
    if (e.key === 'Escape') field.querySelector('button').click();
  };
  told.onclick = (e) => {
    const i = e.target.closest('.idea');
    if (i) {
      input.value = i.textContent;
      search();
    }
  };
  field.querySelector('.search button').onclick = (e) => {
    e.preventDefault();
    input.value = '';
    field.hidden = true;
    header.filters.narrow(null, {});
    keeper.save();
  };
  state.find = find;
  if (state.wantsSearch) {
    state.wantsSearch = false;
    find();
  }
}
addEventListener('keydown', (e) => {
  if (state.find && ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !e.target.closest('input')))) {
    e.preventDefault();
    state.find();
  }
});
function collectionsPage() {
  const row = (href, i, l, n) =>
    `<a class="row" href="${href}">${icon(i)}<span class="grow">${l}</span><span class="count">${n || ''}</span>${icon('chevron-right').replace('"i"', '"i go"')}</a>`;
  const root =
    el(`<div class="manage"><main><header class="pagehead"><h1>Collections</h1><button class="pill glass" data-do="look" aria-label="Appearance">${icon('lightbulb')}</button></header>
    <section class="block"><h2>Albums</h2><div class="shelf">${albums.map((a) => `<a class="card" href="#/manage/album/${a.slug}"><div class="pic" style="--c:${a.cover.c}"><img src="${a.cover.small}" alt="">${a.locked ? icon('lock') : ''}</div><b></b><span>${a.files.length} files</span></a>`).join('')}</div></section>
    <section class="block"><h2>Sharing</h2><div class="list">${pages
      .slice(0, 4)
      .map((p) => row(`#/manage/${p.id}`, p.icon, p.title, p.count?.()))
      .join('')}</div></section>
    <section class="block"><h2>Manage</h2><div class="list">${pages
      .slice(4)
      .map((p) => row(`#/manage/${p.id}`, p.icon, p.title, p.count?.()))
      .join('')}</div></section><div class="foot"></div></main></div>`);
  root.querySelectorAll('.card b').forEach((name, i) => {
    name.textContent = albums[i].title;
  });
  root.prepend(sidebar('collections'));
  page.replaceChildren(root);
  root.querySelector('[data-do=look]').onclick = lookSheet;
  const bar = bottomBar('collections', (k) => {
    state.wantsSearch = k === 'search';
    location.hash = k === 'collections' ? '#/manage/collections' : '#/manage';
  });
  document.body.append(bar.host);
  state.bar = bar;
}
/** One of the pages behind Collections. pages.js says what is on it. */
function morePage(kind) {
  const root = el('<div class="manage"><main></main></div>'),
    main = root.firstChild;
  root.prepend(sidebar(kind.id));
  page.replaceChildren(root);
  const bar = bottomBar('collections', (k) => {
    state.wantsSearch = k === 'search';
    location.hash = k === 'collections' ? '#/manage/collections' : '#/manage';
  });
  document.body.append(bar.host);
  state.bar = bar;
  const head = (...actions) => {
    const top = el(
      `<header class="pagehead"><a class="pill glass" href="#/manage/collections" aria-label="Collections">${icon('chevron-left')}</a><h1>${kind.title}</h1></header>`,
    );
    top.append(...actions);
    main.append(top);
  };
  const draw = () => {
    state.grid?.destroy();
    state.grid = null;
    state.header?.destroy();
    state.header = null;
    main.replaceChildren();
    kind.draw({
      main,
      head,
      draw,
      state,
      theme,
      look,
      sheet,
      lookSheet,
      facts,
      amount,
      copy,
      access,
      saveLock: (lock) => lockSheet(lock, { sheet, files: there(), changed: draw }),
      linkTo,
      secret,
      pageLink,
      go: (hash, wants) => {
        Object.assign(state, wants);
        location.hash = hash;
      },
    });
  };
  draw();
}
/** Which locked files were opened in this visit. */
const passed = new Set(JSON.parse(sessionStorage.getItem('flickroll-demo:passed') ?? '[]'));
/** A locked file in a public album: there is something, but not what. */
function shutPhoto(f) {
  const { id, w, h, date } = f;
  const name = 'Locked';
  const render = () => el(`<span class="shut-tile">${icon('lock')}</span>`);
  return {
    id,
    name,
    alt: name,
    width: w,
    height: h,
    w,
    h,
    date,
    size: 'Unknown',
    shut: true,
    color: '#7d8590',
    src: '',
    render,
  };
}
/** One file, for whoever has the link to it. */
function filePage(f) {
  if (f.lock && !passed.has(f.id))
    return gatePage({
      what: 'file',
      rules: f.rules,
      pass() {
        passed.add(f.id);
        sessionStorage.setItem('flickroll-demo:passed', JSON.stringify([...passed]));
        filePage(f);
      },
    });
  usePhoto(f.c);
  const root = el(
    `<div class="public one"><header class="pagehead"><h1></h1><button class="pill glass" data-do="share" aria-label="Share">${icon('share')}</button></header><main></main><div class="foot"></div></div>`,
  );
  root.querySelector('h1').textContent = f.name;
  root.querySelector('.foot').textContent = f.secret ? 'This is only shown to people who have its link.' : '';
  root.querySelector('[data-do=share]').onclick = () => share(f);
  page.replaceChildren(root);
  const show = (instant) => {
    state.viewer = openViewer(grid, {
      ...theme(),
      index: 0,
      instant,
      info: (file) => facts(file, false),
      actions: [
        { id: 'share', label: 'Share', icon: icon('share'), place: 'start', run: () => share(f) },
        {
          id: 'download',
          label: 'Download',
          icon: icon('download'),
          place: 'end',
          shown: mayDownload,
          run: () => download([f]),
        },
      ],
    });
  };
  const grid = mountGrid(root.querySelector('main'), {
    ...theme(),
    items: [photo(f, false)],
    shape: 'whole',
    label: f.name,
    onOpen: () => show(false),
  });
  state.grid = grid;
  show(true);
}
function lostPage() {
  page.replaceChildren(
    el(
      `<main class="gate">${icon('link')}<h1>This link doesn’t work</h1><p>It was replaced, or what it opened is gone. Links made in this demo only work in the browser that made them.</p><a class="second" href="#/albums">See the public albums</a></main>`,
    ),
  );
}
function albumPage(a) {
  if (a.locked && !state.unlocked)
    return gatePage({
      what: 'album',
      rules: a.files[0].rules,
      pass() {
        state.unlocked = true;
        sessionStorage.setItem('flickroll-demo:unlocked', '1');
        albumPage(a);
      },
    });
  const { face, shown } = a;
  usePhoto(face.c);
  const root =
    el(`<div class="album" style="--hue:${a.hue}"><nav class="bar" data-flickroll-fixed><a class="pill glass" href="#/albums" aria-label="All albums">${icon('chevron-left')}</a><div class="mid"><span class="pill glass text"></span></div><button class="pill glass" data-do="look" aria-label="Appearance">${icon('lightbulb')}</button><button class="pill glass" data-do="share" aria-label="Share">${icon('share')}</button></nav>
    <header class="hero"><div class="cover" style="--c:${face.c}"><img src="${face.src}" alt="" style="object-position:${a.focus ?? '50%'}"></div><div class="words"><div class="slot"></div><div class="lede"><p>${a.about}</p><p>${shown.length} pictures, ${a.when}</p></div></div></header><main></main><div class="foot"></div></div>`);
  root.querySelector('.bar .text').textContent = a.title;
  root.querySelector('.slot').replaceWith(title(a.title));
  const top = root.querySelector('.cover img'),
    read = () => {
      if (!top.isConnected) return;
      cover = edgeColor(top);
      paintPage();
    };
  document.body.style.setProperty('--hue', a.hue);
  document.body.style.setProperty('--tint', 1);
  document.documentElement.style.cssText += `;--hue:${a.hue};--tint:1`;
  page.replaceChildren(root);
  retitle();
  // Only now: a picture that isn't in the page yet can't be decoded.
  top.decode().then(read, () => {});
  const place = state.fresh ? recallPlace(placeName()) : null;
  const show = (index, instant = false) => {
    state.viewer = openViewer(grid, {
      ...theme(),
      index,
      instant,
      onIndex: (_, f) => keeper.opened(f.id),
      onClose: () => keeper.opened(null),
      info: (f) => facts(f, false),
      actions: [
        { id: 'share', label: 'Share', icon: icon('share'), place: 'start', run: (f) => share(f) },
        {
          id: 'download',
          label: 'Download',
          icon: icon('download'),
          place: 'end',
          shown: mayDownload,
          run: (f) => download([f]),
        },
      ],
    });
  };
  const grid = mountGrid(root.querySelector('main'), {
    ...theme(),
    items: shown.map((f) => (f.lock && !a.locked && !passed.has(f.id) ? shutPhoto(f) : photo(f, false))),
    shape: 'whole',
    label: a.title,
    onOpen: (index, item) => {
      if (item.shut) location.hash = `#/open/${item.id}`;
      else show(index);
    },
    ...(place && { step: place.step }),
  });
  state.grid = grid;
  const keeper = keepPlace({ name: placeName(), grid }, place);
  state.keeper = keeper;
  const opened = place?.open ? grid.items.findIndex((f) => f.id === place.open) : -1;
  if (opened >= 0) show(opened, true);
  root.querySelector('[data-do=look]').onclick = lookSheet;
  root.querySelector('[data-do=share]').onclick = () => share(null, a.title);
  const head = root.querySelector('.bar'),
    img = root.querySelector('.cover img'),
    heading = root.querySelector('.title');
  state.scroll = () => {
    head.classList.toggle('past', heading.getBoundingClientRect().bottom < 60);
    img.style.scale = scrollY < 0 ? 1 - scrollY / 420 : 1;
  };
}
function gatePage({ what, rules: { rules, all }, pass }) {
  usePhoto('#4c5c93');
  document.documentElement.style.cssText += ';--hue:265;--tint:1';
  const has = (...kinds) => rules.some(({ kind }) => kinds.includes(kind));
  const discord = has('people', 'server');
  const ways = [has('password') && 'enter the password', discord && 'log in with Discord'].filter(Boolean);
  const how = ways.length ? ways.join(all ? ' and ' : ' or ') : 'open it on one of the owner’s own devices';
  const left = new Set([has('password') && 'password', discord && 'discord'].filter(Boolean));
  const root = el('<main class="gate-page"></main>');
  page.replaceChildren(root);
  let gate = null;
  const did = (way) => {
    left.delete(way);
    if (!all || !left.size) return pass();
    toast('One more to go');
    draw();
  };
  function draw() {
    gate?.destroy();
    gate = mountGate(root, {
      look: look.look,
      title: `This ${what} is locked`,
      text: `${how[0].toUpperCase()}${how.slice(1)}.`,
      ...(left.has('password') && {
        onPassword: async (password) => {
          if (password === 'wrong') return 'That password is not right. Try again.';
          did('password');
          return true;
        },
      }),
      ways: left.has('discord')
        ? [{ label: 'Log in with Discord', icon: icon('log-in'), onClick: () => did('discord') }]
        : [],
    });
  }
  draw();
}
function albumsPage() {
  const root = el(
    `<div class="public"><header class="pagehead"><h1>Albums</h1><button class="pill glass" data-do="look" aria-label="Appearance">${icon('lightbulb')}</button></header><div class="stack"></div><div class="foot"></div></div>`,
  );
  for (const a of albums.filter((x) => x.access === 'listed' && x.shown.length)) {
    const shut = a.locked && !state.unlocked;
    const card = el(
      `<a href="#/albums/${a.slug}" style="--hue:${a.hue}"><div class="cover">${shut ? `<div class="shut">${icon('lock')}</div>` : `<img src="${a.face.src}" alt="" style="object-position:${a.focus ?? '50%'}">`}</div><div class="words"><div class="slot"></div><p class="meta">${shut ? 'Locked' : `${a.shown.length} pictures, ${a.when}`}</p></div></a>`,
    );
    card.dataset.seed = a.face.c;
    card.querySelector('.slot').replaceWith(title(shut ? 'Locked album' : a.title));
    root.querySelector('.stack').append(card);
  }
  page.replaceChildren(root);
  retitle();
  tintCards();
  root.querySelector('[data-do=look]').onclick = lookSheet;
}
const tintCards = () => {
  for (const c of document.querySelectorAll('.stack a'))
    c.style.cssText = `--hue:${c.style.getPropertyValue('--hue')};${look.look === 'material' && look.material === 'photos' ? schemeVars(c.dataset.seed) : ''}`;
};
function route() {
  if (location.hash.length < 3) history.replaceState(null, '', '#/manage');
  if (location.hash === state.at) return;
  const back = state.stack.at(-1)?.hash === location.hash ? state.stack.pop() : null;
  if (!back && state.at !== undefined && page.firstChild)
    state.stack.push({ hash: state.at, scroll: scrollY, picture: snapshot(page) });
  state.at = location.hash;
  for (const s of sheets) s.destroy();
  sheets.clear();
  state.fresh = state.fresh === undefined;
  state.keeper?.destroy();
  state.keeper = null;
  state.viewer?.destroy();
  state.viewer = null;
  state.grid?.destroy();
  state.grid = null;
  state.header?.destroy();
  state.header = null;
  state.find = null;
  state.changed = null;
  state.bar?.destroy();
  state.bar = null;
  state.scroll = null;
  document.documentElement.style.removeProperty('--hue');
  document.documentElement.style.removeProperty('--tint');
  document.body.style.removeProperty('--hue');
  document.body.style.removeProperty('--tint');
  usePhoto('#47898b');
  cover = null;
  paintPage();
  const [, a, b, c] = location.hash.split('/');
  const album = albums.find((x) => x.slug === (a === 'manage' ? c : b));
  const shared = a === 'a' && b ? albums.find((x) => x.access === 'link' && x.secret === b) : null;
  const file =
    a === 'f' && b
      ? there().find((f) => f.secret === b)
      : a === 'open'
        ? there().find((f) => f.id === decodeURIComponent(b) && !f.secret)
        : null;
  if (shared) albumPage(shared);
  else if (file) filePage(file);
  else if (['a', 'f', 'open'].includes(a) || (a === 'albums' && b && album?.access !== 'listed')) lostPage();
  else if (a === 'albums') album ? albumPage(album) : albumsPage();
  else {
    const more = pages.find((p) => p.id === b);
    // Straight to one picture, from the start page.
    if (b === 'file') {
      state.wantsOpen = decodeURIComponent(c ?? '');
      history.replaceState(null, '', '#/manage');
      state.at = location.hash;
    }
    more ? morePage(more) : b === 'collections' ? collectionsPage() : managePage(album?.slug);
  }
  // After a reload the page has already gone back to its place.
  if (!state.fresh || !state.keeper) scrollTo(0, back?.scroll ?? 0);
  state.scroll?.();
  state.routed?.();
  state.routed = null;
}
history.scrollRestoration = 'manual';
addEventListener('hashchange', route);
const goingBack = mountBackGesture({
  page,
  style: look.look === 'material' ? 'predictive' : 'slide',
  preview: () => state.stack.at(-1)?.picture ?? null,
  enabled: () => state.stack.length > 0 && !state.grid?.selecting,
  onBack: () =>
    new Promise((done) => {
      state.routed = done;
      history.back();
    }),
});
for (const type of ['gesturestart', 'gesturechange'])
  document.addEventListener(type, (e) => e.preventDefault(), { passive: false });
let ticking = false;
addEventListener(
  'scroll',
  () => {
    if (!ticking && state.scroll) {
      ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        state.scroll?.();
      });
    }
  },
  { passive: true },
);
let wait = 0;
addEventListener('resize', () => {
  clearTimeout(wait);
  wait = setTimeout(retitle, 80);
});
let last = look.look;
let worn = JSON.stringify(theme());
onLook(() => {
  tintCards();
  // Colours are variables, so only another look or movement needs new tiles.
  const next = JSON.stringify(theme());
  if (next !== worn) {
    worn = next;
    state.grid?.setLook(theme());
    state.header?.setLook(look.look);
  }
  state.header?.setEdges(look.edges);
  paintPage();
  goingBack.setStyle(look.look === 'material' ? 'predictive' : 'slide');
  if (last !== look.look) {
    last = look.look;
    requestAnimationFrame(retitle);
    document.fonts.ready.then(retitle);
  }
});
document.fonts.load('800 40px Anybody');
document.fonts.load("800 40px 'Google Sans Wide'").then(retitle);
document.fonts.ready.then(retitle);
route();
putBack();
