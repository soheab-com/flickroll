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
  tick,
  type Viewer,
} from '../src/index.js';
import photos from './photos.json';

type Kind = 'picture' | 'video' | 'gif' | 'file';
interface Item extends Photo {
  kind: Kind;
  by?: string;
}

// The things in the box -------------------------------------------------------------------------------------------------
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
const LOOK = 'shoebox-demo:look';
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
const PLACE = 'shoebox-demo:place';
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
select.className = 'sbx-chip';
select.textContent = 'Select';
select.addEventListener('click', () => {
  tick();
  grid.select(!grid.selecting);
});

const kind = (id: Kind, label: string) => ({ id, label, test: (item: Item) => item.kind === id });
const header: Header<Item> = mountHeader(library, {
  title: 'Everything',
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
  if (await confirmFrom(bin, { message: 'Take this out of the box?', action: 'Delete', look }))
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
  label: 'Everything in the box',
  selectable: true,
  dates: true,
  ...(place && { step: place.step, shape: place.shape }),
  menu: (chosen, tile) =>
    offer(chosen, async () => {
      const message = chosen.length > 1 ? `Take these ${chosen.length} out of the box?` : 'Take this out of the box?';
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
