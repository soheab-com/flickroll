// Choose, try, copy. The preview is made with the same options as the code that is shown.

import {
  confirmFrom,
  icons,
  matchesQuery,
  mountGrid,
  mountHeader,
  openViewer,
  readQuery,
  setHaptics,
} from '../../src/index.js';
import { check, choice, copyButtons, dated, exampleFilters, knob, range, writeCode } from '../kit.js';
import { stay } from '../stay.js';
import { css, html, onTop, typescript } from './code.js';
import { decode, defaults, encode, groups } from './config.js';

const KEY = 'flickroll-builder:config';
const $ = (selector) => document.querySelector(selector);
const preview = $('#preview');
const screen = $('.screen');
const panel = $('.panel');
const kept = () => {
  try {
    return localStorage.getItem(KEY) ?? '';
  } catch {
    return '';
  }
};
let config = decode(location.hash.slice(1) || kept());
let items = dated();
const loved = new Set(items.filter((item) => item.loved).map(({ id }) => id));
let parts = [];

// The preview -----------------------------------------------------------------------------------------------------------
function build() {
  const at = preview.scrollTop;
  for (const part of parts) part.destroy();
  parts = [];
  preview.replaceChildren();
  const c = config;
  const { look } = c;
  setHaptics(c.haptics);
  const colors = {
    '--flk-accent': c.accent,
    '--flk-on-accent': onTop(c.accent),
    '--flk-surface': c.surface,
    '--flk-ink': c.ink,
    '--flk-raised': `color-mix(in srgb, ${c.ink} 11%, ${c.surface})`,
  };
  for (const [name, value] of Object.entries(colors)) {
    // On the page itself, because the viewer and menus lie outside the preview.
    if (c.colors) document.body.style.setProperty(name, value);
    else document.body.style.removeProperty(name);
  }
  const spring = c.bounce ? { spring: { dampingRatio: 1 - c.bounce * 0.05 } } : {};
  for (const item of items)
    item.badge = () => {
      if (!c.favourite || !loved.has(item.id)) return null;
      const mark = document.createElement('span');
      mark.innerHTML = icons.heart.replace('fill="none"', 'fill="currentColor"');
      return mark.firstChild;
    };
  let grid = null;
  let header = null;
  const love = (ids) => {
    const all = ids.every((id) => loved.has(id));
    for (const id of ids) all ? loved.delete(id) : loved.add(id);
    grid.redraw(ids);
  };
  const remove = (ids) => {
    items = items.filter(({ id }) => !ids.includes(id));
    header?.filters.setItems(items);
    grid.setItems(header ? header.items : items);
  };
  const filters = [
    ...(c.favourite ? [{ ...exampleFilters[0], test: ({ id }) => loved.has(id) }] : []),
    exampleFilters[1],
  ];
  if (c.header) {
    header = mountHeader(preview, {
      title: c.title || 'Library',
      items,
      look,
      edges: 'plain',
      ...(c.filters && { filters }),
      ...(c.sorts && {
        sorts: [
          { id: 'new', label: 'Newest first', compare: (a, b) => b.date - a.date },
          { id: 'old', label: 'Oldest first', compare: (a, b) => a.date - b.date },
        ],
      }),
      onChange: (left) => grid.setItems(left),
    });
    if (c.search && c.filters) {
      const search = Object.assign(document.createElement('input'), {
        type: 'search',
        placeholder: 'Videos from last month',
      });
      search.setAttribute('aria-label', 'Search the preview');
      header.below.append(search);
      search.addEventListener('input', () => {
        const query = readQuery(search.value, filters);
        header.filters.narrow((photo) => matchesQuery(photo, query, { text: ({ alt }) => alt }), query.state);
      });
    }
  }
  const open = (index) =>
    openViewer(grid, {
      index,
      look,
      zoomToClose: c.zoomToClose,
      pullToClose: c.pullToClose,
      swipeToClose: c.swipeToClose,
      maxZoom: c.maxZoom,
      autoplay: c.autoplay,
      filmstrip: c.filmstrip,
      float: c.float,
      ...spring,
      ...(c.info && {
        infoOpen: c.infoOpen,
        info: (photo) => {
          const details = document.createElement('div');
          details.className = 'facts';
          details.textContent = `${photo.alt}, ${photo.width} × ${photo.height}`;
          return details;
        },
      }),
      ...(c.capture && {
        onCapture: (frame) => {
          const link = Object.assign(document.createElement('a'), {
            href: URL.createObjectURL(frame),
            download: 'frame.png',
          });
          link.click();
        },
      }),
      actions: [
        ...(c.favourite
          ? [
              {
                id: 'love',
                label: 'Favourite',
                icon: icons.heart,
                key: 'f',
                on: ({ id }) => loved.has(id),
                run: ({ id }) => love([id]),
              },
            ]
          : []),
        ...(c.float
          ? [{ id: 'float', label: 'Picture in picture', icon: icons.play, run: (_, viewer) => void viewer.float() }]
          : []),
        ...(c.remove
          ? [
              {
                id: 'delete',
                label: 'Delete',
                icon: icons.bin,
                place: 'end',
                run: async ({ id }, viewer, button) => {
                  if (
                    c.ask &&
                    !(await confirmFrom(button, { message: 'Delete this picture?', action: 'Delete', look }))
                  )
                    return;
                  await viewer.remove(() => remove([id]));
                },
              },
            ]
          : []),
      ],
    });
  grid = mountGrid(preview, {
    items: header ? header.items : items,
    look,
    shape: c.shape,
    step: c.step,
    gap: c.gap,
    dates: c.dates,
    pinch: c.pinch,
    zoomToOpen: c.zoomToOpen,
    selectable: c.selectable,
    ...spring,
    ...(c.menu && {
      menu: (chosen, tile) => {
        const ids = chosen.map(({ id }) => id);
        const choices = [];
        if (c.favourite) choices.push({ label: 'Favourite', icon: icons.heart, closes: true, pick: () => love(ids) });
        if (c.remove)
          choices.push({
            label: 'Delete',
            icon: icons.bin,
            danger: true,
            closes: true,
            pick: async () => {
              if (
                !c.ask ||
                (await confirmFrom(tile, { message: 'Delete this?', action: 'Delete', look, spot: 'beside' }))
              )
                remove(ids);
            },
          });
        if (!choices.length) choices.push({ label: 'Copy link', closes: true, pick: () => {} });
        return [{ many: false, choices }];
      },
    }),
    onView: (seen) => header?.view(seen),
    onOpen: open,
  });
  parts = [grid, ...(header ? [header] : [])];
  preview.scrollTop = at;
}

// Settings --------------------------------------------------------------------------------------------------------------
const shown = () =>
  groups
    .flatMap(({ items: list }) => list.filter(([, , , , when]) => !when || when(config)).map(([key]) => key))
    .join();
function change(key, value) {
  const before = shown();
  // Each look has its own usual space.
  const usual = { glass: 2, material: 4 };
  const gap = key === 'look' && config.gap === usual[config.look] ? { gap: usual[value] } : {};
  config = { ...config, [key]: value, ...gap };
  save();
  if (shown() !== before || 'gap' in gap) drawPanel();
  build();
  drawCode();
}
function save() {
  const text = encode(config);
  history.replaceState(null, '', text ? `#${text}` : location.pathname);
  try {
    localStorage.setItem(KEY, text);
  } catch {
    // The link has it too.
  }
}
function control([key, label, type, list, , turn = (value) => value]) {
  const set = (value) => change(key, value);
  if (type === 'choice') return choice(label, list, config[key], set);
  if (type === 'check') return check(label, config[key], set);
  if (type === 'range') return range(label, ...list, turn(config[key]), (value) => set(turn(value)));
  const input = Object.assign(document.createElement('input'), {
    type: type === 'color' ? 'color' : 'text',
    value: config[key],
    maxLength: 40,
  });
  input.addEventListener('input', () => set(input.value));
  return knob(label, input);
}
function drawPanel() {
  const open = new Map([...panel.querySelectorAll('details')].map((group) => [group.dataset.title, group.open]));
  const focus = [...panel.querySelectorAll('input, button')].indexOf(document.activeElement);
  panel.replaceChildren(
    ...groups.map(({ title, open: first = false, items: list }) => {
      const group = document.createElement('details');
      group.dataset.title = title;
      group.open = open.get(title) ?? first;
      const options = Object.assign(document.createElement('div'), { className: 'options' });
      options.append(...list.filter(([, , , , when]) => !when || when(config)).map(control));
      group.append(Object.assign(document.createElement('summary'), { textContent: title }), options);
      return group;
    }),
  );
  if (focus >= 0) panel.querySelectorAll('input, button')[focus]?.focus();
}

// Code ------------------------------------------------------------------------------------------------------------------
const tabs = [...document.querySelectorAll('[data-tab]')];
let tab = 'ts';
function drawCode() {
  const text = { ts: typescript, html, css }[tab](config);
  writeCode($('.result code'), text, tab);
}
for (const [at, button] of tabs.entries()) {
  const choose = (chosen) => {
    tab = chosen.dataset.tab;
    for (const other of tabs) {
      other.setAttribute('aria-selected', String(other === chosen));
      other.tabIndex = other === chosen ? 0 : -1;
    }
    drawCode();
  };
  button.addEventListener('click', () => choose(button));
  button.addEventListener('keydown', ({ key }) => {
    const by = { ArrowRight: 1, ArrowLeft: -1 }[key];
    if (!by) return;
    const next = tabs[(at + by + tabs.length) % tabs.length];
    choose(next);
    next.focus();
  });
}
for (const button of document.querySelectorAll('button[data-screen]'))
  button.addEventListener('click', () => {
    screen.dataset.screen = button.dataset.screen;
    for (const other of document.querySelectorAll('button[data-screen]'))
      other.setAttribute('aria-pressed', String(other === button));
  });
$('#again').addEventListener('click', () => {
  config = { ...defaults };
  items = dated();
  save();
  drawPanel();
  build();
  drawCode();
});
const share = $('#share');
share.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(location.href);
    share.textContent = 'Copied';
  } catch {
    share.textContent = 'It’s in the address bar';
  }
  setTimeout(() => {
    share.textContent = 'Copy link';
  }, 1600);
});
addEventListener('hashchange', () => {
  config = decode(location.hash.slice(1));
  drawPanel();
  build();
  drawCode();
});
panel.addEventListener('submit', (event) => event.preventDefault());
copyButtons();
drawPanel();
build();
drawCode();
stay('builder', '.panel > details', '[data-tab], button[data-screen]');
