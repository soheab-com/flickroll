import { filePreview, pdfFile, textFile } from '../src/files/index.js';
import {
  confirmFrom,
  type Grid,
  type Header,
  icons,
  keepPlace,
  type Look,
  listenForTaps,
  type MenuSection,
  mountGrid,
  mountHeader,
  openViewer,
  type Photo,
  recallPlace,
  reducedMotion,
  tick,
  type Viewer,
} from '../src/index.js';
import photos from './photos.json';

type Kind = 'picture' | 'video' | 'gif' | 'file';
interface Item extends Photo {
  kind: Kind;
  by?: string;
}

// The library's items ---------------------------------------------------------------------------------------------------
const today = new Date();
const daysAgo = (days: number) => new Date(today.getFullYear(), today.getMonth(), today.getDate() - days, 14);
const title = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);

const pictures: Item[] = photos.map((photo, i) => {
  const at = `photos/${photo.id}`;
  const kind: Kind = photo.id.startsWith('v-') ? 'video' : photo.id.startsWith('g-') ? 'gif' : 'picture';
  return {
    id: photo.id,
    kind,
    by: photo.by,
    src: `${at}.webp`,
    thumb: kind === 'gif' ? `${at}.webp` : `${at}-s.webp`,
    width: photo.width,
    height: photo.height,
    color: photo.color,
    placeholder: photo.placeholder,
    alt: title(photo.seen || 'A photo'),
    // The films come near the top, so they're found without scrolling.
    date: daysAgo(kind === 'picture' ? Math.floor(i * 2.3) : 1 + (i % 3) * 2),
    ...(kind !== 'picture' && { frames: { src: `${at}-f.webp` } }),
    ...(kind === 'video' && { video: `${at}.mp4`, preview: `${at}-p.mp4`, duration: '0:10' }),
    ...(kind === 'gif' && { gif: `${at}.gif`, duration: 'GIF' }),
  };
});

const names = ['thumbs.py', 'swipe.js', 'schema.sql', 'config.toml', 'notes.md', 'guide.pdf'];
const files: Item[] = await Promise.all(
  names.map(async (name, i): Promise<Item> => {
    const url = `files/${name}`;
    const pdf = name.endsWith('.pdf');
    const start = pdf ? undefined : (await (await fetch(url)).text()).slice(0, 900);
    return {
      id: name,
      kind: 'file',
      src: '',
      width: 3,
      height: 4,
      alt: name,
      date: daysAgo(3 + i * 6),
      render: () => filePreview(name, start),
      document: pdf
        ? pdfFile({
            url,
            name,
            worker: new URL('pdf.worker.js', import.meta.url).href,
            load: () => import('pdfjs-dist'),
          })
        : textFile({ url, name }),
    };
  }),
);
let items = [...pictures, ...files].sort((a, b) => b.date!.getTime() - a.date!.getTime());

const loved = new Set(['coast-02', 'autumn-03']);
for (const item of items)
  item.badge = () => {
    if (!loved.has(item.id)) return null;
    const mark = document.createElement('span');
    mark.className = 'loved';
    mark.innerHTML = icons.heart;
    return mark;
  };

// The look --------------------------------------------------------------------------------------------------------------
const LOOK = 'flickroll-demo:look';
const root = document.documentElement;
let look: Look = root.dataset.look === 'material' ? 'material' : 'glass';
let theme = root.dataset.theme ?? 'system';
function paint() {
  if (theme === 'system') delete root.dataset.theme;
  else root.dataset.theme = theme;
  root.dataset.look = look;
  for (const button of document.querySelectorAll<HTMLElement>('.seg button'))
    button.setAttribute('aria-pressed', String(button.dataset.look === look || button.dataset.theme === theme));
}
listenForTaps();
for (const button of document.querySelectorAll<HTMLElement>('.seg button'))
  button.addEventListener('click', () => {
    tick();
    if (button.dataset.look) look = button.dataset.look as Look;
    else theme = button.dataset.theme!;
    paint();
    header.setLook(look);
    grid.setLook({ look });
    try {
      localStorage.setItem(LOOK, JSON.stringify({ look, theme }));
    } catch {
      // Then it's only for now.
    }
  });
paint();

const toast = document.querySelector<HTMLElement>('.toast')!;
let hiding = 0;
function say(text: string) {
  toast.textContent = text;
  toast.hidden = false;
  clearTimeout(hiding);
  hiding = window.setTimeout(() => {
    toast.hidden = true;
  }, 2200);
}

// The library -----------------------------------------------------------------------------------------------------------
const PLACE = 'flickroll-demo:place';
const place = recallPlace(PLACE);
const library = document.querySelector<HTMLElement>('#library')!;
let grid: Grid<Item>;
let viewer: Viewer | null = null;

function love(chosen: readonly Item[]) {
  const all = chosen.every(({ id }) => loved.has(id));
  for (const { id } of chosen) all ? loved.delete(id) : loved.add(id);
  grid.redraw(chosen.map(({ id }) => id));
  header.filters.setItems(items);
}
function take(ids: readonly string[]) {
  items = items.filter(({ id }) => !ids.includes(id));
  header.filters.setItems(items);
  grid.setItems(header.items);
  say('Gone until you reload');
}
const offer = (chosen: readonly Item[], away: () => void): MenuSection[] => [
  {
    many: false,
    choices: [
      {
        label: chosen.every(({ id }) => loved.has(id)) ? 'Not a favourite' : 'Favourite',
        icon: icons.heart,
        closes: true,
        pick: () => love(chosen),
      },
    ],
  },
  { many: false, choices: [{ label: 'Delete', icon: icons.bin, danger: true, closes: true, pick: away }] },
];

const select = document.createElement('button');
select.type = 'button';
select.className = 'flk-chip';
select.textContent = 'Select';
select.addEventListener('click', () => {
  tick();
  grid.select(!grid.selecting);
});

const kind = (id: Kind, label: string) => ({ id, label, test: (item: Item) => item.kind === id });
const header: Header<Item> = mountHeader(library, {
  title: 'Library',
  items,
  look,
  ...(place?.filters && { state: place.filters }),
  actions: [select],
  filters: [
    { id: 'loved', label: 'Favourites', test: ({ id }) => loved.has(id) },
    {
      id: 'kind',
      label: 'Kind',
      options: [kind('picture', 'Pictures'), kind('video', 'Videos'), kind('gif', 'GIFs'), kind('file', 'Files')],
    },
  ],
  onChange: (next) => grid.setItems(next),
});

/** Ask, and let it fall into the bin of the viewer. */
async function discard(item: Item) {
  const bin = viewer?.element.querySelector<HTMLElement>('[aria-label="Delete"]');
  if (!viewer || !bin) return;
  if (await confirmFrom(bin, { message: 'Delete this?', action: 'Delete', look }))
    await viewer?.remove(() => take([item.id]), bin);
}
function open(index: number, instant = false) {
  viewer = openViewer(grid, {
    index,
    instant,
    look,
    float: true,
    title: (item) => ({
      title: item.alt ?? item.id,
      detail: item.date!.toLocaleDateString(undefined, { day: 'numeric', month: 'long' }),
    }),
    info: (item) => {
      const facts = document.createElement('div');
      facts.className = 'facts';
      const name = Object.assign(document.createElement('h2'), { textContent: item.alt ?? item.id });
      const about = item.by
        ? `By ${item.by}. ${item.width} × ${item.height}`
        : 'A file, shown as text. Nothing in it runs.';
      facts.append(name, Object.assign(document.createElement('p'), { textContent: about }));
      return facts;
    },
    menu: (item) => offer([item], () => void discard(item)),
    actions: [
      {
        id: 'love',
        label: 'Favourite',
        icon: icons.heart,
        key: 'f',
        on: ({ id }) => loved.has(id),
        run: (item) => love([item]),
      },
      {
        id: 'delete',
        label: 'Delete',
        icon: icons.bin,
        key: 'Delete',
        place: 'end',
        run: (item) => void discard(item),
      },
    ],
    onIndex: (_, item) => keeper.opened(item.id),
    onClose: () => {
      viewer = null;
      keeper.opened(null);
    },
  });
}

grid = mountGrid(library, {
  items: header.items,
  look,
  label: 'The library',
  selectable: true,
  dates: true,
  ...(place && { step: place.step, shape: place.shape }),
  menu: (chosen, tile) =>
    offer(chosen, async () => {
      const message = chosen.length > 1 ? `Delete these ${chosen.length}?` : 'Delete this?';
      if (!(await confirmFrom(tile, { message, action: 'Delete', look, spot: 'beside' }))) return;
      grid.select(false);
      take(chosen.map(({ id }) => id));
    }),
  onOpen: (index) => open(index),
  onView: (seen) => header.view(seen),
  onSelect: ({ selecting, items: chosen }) => {
    select.textContent = selecting ? 'Done' : 'Select';
    header.setStatus(selecting ? `${chosen.length} selected` : null);
  },
});
const keeper = keepPlace({ name: PLACE, grid, header }, place);
const was = place?.open ? grid.items.findIndex(({ id }) => id === place.open) : -1;
if (was >= 0) open(was, true);

// The roll at the top ---------------------------------------------------------------------------------------------------
const top = document.querySelector<HTMLElement>('.top')!;
const word = top.querySelector<HTMLElement>('h1')!;
const roll = top.querySelector<HTMLElement>('.roll')!;
const shown = [
  'coast-01',
  'autumn-07',
  'night-02',
  'coast-05',
  'autumn-11',
  'coast-02',
  'night-04',
  'coast-17',
  'autumn-01',
  'night-07',
  'coast-08',
  'autumn-06',
  'coast-03',
  'night-01',
];
const frames = shown.flatMap((id) => pictures.filter((picture) => picture.id === id));
/** Dark enough or light enough to read on. */
function shade(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
  const pale = (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.62;
  return { pale, color: `color-mix(in oklab, ${hex} 76%, ${pale ? '#fff' : '#000'})` };
}
let dragged = false;
const prints = frames.map((picture) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.style.aspectRatio = `${picture.width} / ${picture.height}`;
  button.style.backgroundColor = picture.color!;
  button.setAttribute('aria-label', `Open ${picture.alt}`);
  button.append(Object.assign(document.createElement('img'), { src: picture.thumb, alt: '', draggable: false }));
  button.addEventListener('click', () => {
    if (dragged) return;
    // It may have been filtered out or deleted.
    const index = grid.items.findIndex(({ id }) => id === picture.id);
    if (index < 0) return say('That one isn’t in the library now');
    tick();
    open(index);
  });
  return button;
});
roll.append(...prints);

let middle = -1;
function tint() {
  const centre = roll.scrollLeft + roll.clientWidth / 2;
  const at = prints.findIndex((print) => print.offsetLeft - roll.offsetLeft + print.offsetWidth + 4 >= centre);
  if (at < 0 || at === middle) return;
  if (middle >= 0) tick();
  middle = at;
  const { pale, color } = shade(frames[at]!.color!);
  top.style.setProperty('--shade', color);
  top.classList.toggle('pale', pale);
}
// The word is squeezed by the speed of the roll, and springs back.
let seenAt = 0;
let speed = 0;
let rush = 0;
let pull = 0;
let frame = 0;
let glide = 0;
let held: { x: number; from: number } | null = null;
function run() {
  const now = roll.scrollLeft;
  speed += (now - seenAt - speed) * 0.35;
  seenAt = now;
  const wanted = Math.max(-42, -Math.abs(speed) * 1.3);
  pull = (pull + (wanted - rush) * 0.16) * 0.72;
  rush += pull;
  word.style.setProperty('--rush', rush.toFixed(1));
  if (glide && !held) {
    roll.scrollLeft += glide;
    glide = Math.abs(glide) < 0.6 ? 0 : glide * 0.95;
  }
  tint();
  if (held || glide || Math.abs(speed) > 0.1 || Math.abs(rush) > 0.1 || Math.abs(pull) > 0.05)
    frame = requestAnimationFrame(run);
  else {
    frame = 0;
    word.style.setProperty('--rush', '0');
  }
}
const wake = () => {
  if (reducedMotion()) return tint();
  if (!frame) frame = requestAnimationFrame(run);
};
roll.addEventListener('scroll', wake, { passive: true });
// Fingers and trackpads already scroll it. A mouse gets to drag.
roll.addEventListener('pointerdown', (event) => {
  dragged = false;
  glide = 0;
  if (event.pointerType === 'mouse' && !event.button) held = { x: event.clientX, from: roll.scrollLeft };
});
addEventListener('pointermove', (event) => {
  if (!held) return;
  if (!dragged && Math.abs(event.clientX - held.x) < 5) return;
  dragged = true;
  roll.classList.add('held');
  roll.scrollLeft = held.from - (event.clientX - held.x);
  wake();
});
addEventListener('pointerup', () => {
  if (!held) return;
  held = null;
  roll.classList.remove('held');
  if (dragged && !reducedMotion()) glide = Math.max(-70, Math.min(70, speed));
  wake();
});
tint();

// Below it --------------------------------------------------------------------------------------------------------------
const touch = matchMedia('(pointer: coarse)').matches;
const tips: [string, string][] = touch
  ? [
      ['Pinch the grid', 'Pictures follow your fingers from a few big ones to hundreds of small ones.'],
      ['Hold a picture', 'Keep your finger down and slide to what you want to do with it.'],
      ['Swipe from anywhere', 'In an open picture, sideways for the next one, up for details, down to put it back.'],
      ['Drag the scrubber', 'On a video, or on a GIF. GIFs can be paused and stepped through here.'],
    ]
  : [
      ['Ctrl and the wheel', 'Zooms the grid from a few big pictures to hundreds of small ones.'],
      ['Right-click a picture', 'Its menu opens where you click. For a whole selection too.'],
      ['Drag a box', 'Selects everything it touches. Shift and Ctrl work as they do on your desktop.'],
      ['Put the mouse away', 'Arrow keys, Enter, Space and Escape do everything. F makes something a favourite.'],
    ];
document.querySelector('#tips')!.append(
  ...tips.map(([what, how]) => {
    const group = document.createElement('div');
    group.append(
      Object.assign(document.createElement('dt'), { textContent: what }),
      Object.assign(document.createElement('dd'), { textContent: how }),
    );
    return group;
  }),
);
const people = [...new Set(photos.filter(({ id }) => !/^[vg]-/.test(id)).map(({ by }) => by))].sort();
document.querySelector('#credits')!.textContent =
  `Photos from Unsplash by ${new Intl.ListFormat('en').format(people)}. Clips from Big Buck Bunny and Sintel, © Blender Foundation, CC BY 3.0, shortened.`;
