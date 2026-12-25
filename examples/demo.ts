import { filePreview, pdfFile, textFile } from '../src/files/index.js';
import {
  confirmFrom,
  type Grid,
  type Header,
  icons,
  keepPlace,
  type Look,
  mountBackGesture,
  mountGrid,
  mountHeader,
  openViewer,
  type Photo,
  recallPlace,
  snapshot,
  type Viewer,
} from '../src/index.js';

// The pictures are drawn here, so the demo needs nothing from outside.
const query = new URLSearchParams(location.search);
const count = Number(query.get('n') ?? 240);
const look = (query.get('look') ?? 'glass') as Look;
const shapes = [
  [3, 2],
  [3, 2],
  [2, 3],
  [1, 1],
  [16, 9],
  [4, 5],
] as const;
const items: Photo[] = Array.from({ length: count }, (_, i) => {
  const [w, h] = shapes[(i * 7) % shapes.length]!;
  const hue = (i * 47) % 360;
  const drawing = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w * 100} ${h * 100}" width="${w * 100}" height="${h * 100}"><defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="hsl(${hue} 70% 72%)"/><stop offset="1" stop-color="hsl(${hue + 50} 65% 38%)"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/><circle cx="68%" cy="34%" r="26" fill="#fff8"/><text x="50%" y="62%" fill="#fff" font-family="sans-serif" font-weight="700" font-size="58" text-anchor="middle">${i + 1}</text></svg>`;
  return {
    id: `p${i + 1}`,
    src: `data:image/svg+xml,${encodeURIComponent(drawing)}`,
    width: w * 100,
    height: h * 100,
    alt: `Picture ${i + 1}`,
    color: `hsl(${hue} 60% 55%)`,
  };
});

if (query.has('video')) Object.assign(items[0]!, { video: '/examples/files/none.mp4' });
if (query.has('gif'))
  Object.assign(items[0]!, { gif: '/unit/fixtures/plain.gif', width: 80, height: 48, duration: 'GIF' });
items.forEach((item, i) => {
  item.date = new Date(2026, 11, 24 - i);
});

// Real files, so reading them can be tried and tested.
if (query.has('files')) {
  const worker = '/node_modules/pdfjs-dist/build/pdf.worker.min.mjs';
  const names = [
    'thumbs.py',
    'swipe.js',
    'schema.sql',
    'config.toml',
    'deploy.yaml',
    'photo.json',
    'views.csv',
    'notes.md',
    'hostile.html',
    'guide.pdf',
  ];
  names.forEach((name, i) => {
    const url = `/examples/files/${name}`;
    items[i] = {
      ...items[i]!,
      id: name,
      alt: name,
      document: name.endsWith('.pdf')
        ? pdfFile({ url, name, worker, load: () => import('pdfjs-dist') })
        : textFile({ url, name }),
      render: () => filePreview(name, name),
    };
  });
}

const page = document.querySelector<HTMLElement>('#page')!;
let grid: Grid<Photo> | null = null;
let viewer: Viewer | null = null;
let library: Header<Photo> | null = null;
let view: ((items: readonly Photo[]) => void) | null = null;
let before: { scroll: number; picture: HTMLElement } | null = null;

const heading = (text: string) => {
  const header = document.createElement('header');
  header.innerHTML = `<h1>${text}</h1>`;
  return header;
};
const button = (text: string, act: () => void) => {
  const element = document.createElement('button');
  element.textContent = text;
  element.onclick = act;
  return element;
};

function albums(scroll = 0) {
  before = null;
  grid?.destroy();
  grid = null;
  const shelf = document.createElement('div');
  shelf.className = 'shelf';
  shelf.innerHTML = '<div></div>'.repeat(8);
  const list = Array.from({ length: 14 }, (_, i) => {
    const element = button(`Album ${i + 1}`, () => {
      before = { scroll: scrollY, picture: snapshot(page) };
      album(i + 1);
    });
    element.className = 'album';
    return element;
  });
  page.replaceChildren(heading('Albums'), shelf, ...list);
  scrollTo(0, scroll);
}

const loved = new Set<string>();
for (const item of items)
  item.badge = () => {
    if (!loved.has(item.id)) return null;
    const mark = document.createElement('span');
    mark.className = 'loved';
    mark.innerHTML = icons.heart;
    return mark;
  };
const PLACE = 'demo-place';
function album(number: number, back = false) {
  const place = back ? recallPlace(PLACE) : null;
  sessionStorage.setItem('demo-album', String(number));
  const header = heading(`Album ${number}`);
  const chip = document.createElement('div');
  chip.className = 'chip';
  chip.dataset.flickrollFixed = '';
  page.replaceChildren(chip, header);
  scrollTo(0, 0);
  if (query.has('header')) {
    header.remove();
    const even = (item: Photo) => Number(item.id.slice(1)) % 2 === 0;
    const size = (from: number, to: number) => (item: Photo) =>
      Number(item.id.slice(1)) >= from && Number(item.id.slice(1)) <= to;
    const top = mountHeader(page, {
      title: `Album ${number}`,
      items,
      look,
      ...(place?.filters && { state: place.filters }),
      date: (date) => date.toISOString().slice(0, 10),
      filters: [
        { id: 'even', label: 'Even', test: even },
        {
          id: 'range',
          label: 'Range',
          options: [
            { id: 'low', label: 'First ten', test: size(1, 10) },
            { id: 'high', label: 'Last ten', test: size(count - 9, count) },
          ],
        },
      ],
      onChange: (next) => grid?.setItems(next),
    });
    view = top.view;
    library = top;
  }
  const show = (index: number, instant = false) => {
    viewer = openViewer(grid!, {
      index,
      instant,
      onIndex: (_, item) => keeper.opened(item.id),
      onClose: () => keeper.opened(null),
      zoomToClose: !query.has('stay'),
      pullToClose: !query.has('stay'),
      swipeToClose: !query.has('stay'),
      ...(query.has('under') && {
        infoUnder: Number(query.get('under')),
        onInfo: (panel: HTMLElement, open: number) => {
          panel.dataset.open = String(open);
        },
      }),
      ...(query.has('plain') && { maxZoom: 1, filmstrip: false, autoplay: false }),
      look,
      ...(query.has('menu') && {
        menu: (item: Photo) => [
          {
            many: false,
            choices: [
              {
                label: 'Say this',
                closes: true,
                pick: () => {
                  document.title = item.id;
                },
              },
            ],
          },
        ],
      }),
      actions: [
        {
          id: 'love',
          label: 'Favourite',
          icon: icons.heart,
          key: 'f',
          on: (item) => loved.has(item.id),
          run: (item) => {
            if (!loved.delete(item.id)) loved.add(item.id);
            grid?.redraw([item.id]);
          },
        },
        {
          id: 'delete',
          label: 'Delete',
          icon: icons.bin,
          place: 'end',
          run: async (item, opened, from) => {
            if (!(await confirmFrom(from, { message: 'Really delete it?', action: 'Delete picture', look }))) return;
            await opened.remove(() => grid?.setItems(grid.items.filter((other) => other.id !== item.id)));
          },
        },
      ],
      float: true,
      info: (item) => {
        const facts = document.createElement('div');
        facts.className = 'facts';
        facts.innerHTML = `<h2>${item.alt}</h2><p>${item.width} by ${item.height}</p><p>Drawn in the browser for this demo.</p>`;
        return facts;
      },
    });
  };
  grid = mountGrid(page, {
    onView: (seen) => view?.(seen),
    items: library?.items ?? items,
    ...(place && { step: place.step, shape: place.shape }),
    look,
    selectable: true,
    zoomToOpen: !query.has('stay'),
    pinch: !query.has('plain'),
    ...(query.has('menu') && {
      menu: (chosen: Photo[], tile: HTMLElement) => [
        {
          many: false,
          choices: [
            {
              label: `Say ${chosen.length}`,
              closes: true,
              pick: () => {
                document.title = chosen.map(({ id }) => id).join();
              },
            },
            ...(query.has('ask')
              ? [
                  {
                    label: 'Remove',
                    closes: true,
                    pick: async () => {
                      const yes = await confirmFrom(tile, {
                        message: 'Really?',
                        action: 'Delete',
                        look,
                        spot: 'beside',
                      });
                      if (yes) grid?.setItems(grid.items.filter((item) => !chosen.includes(item)));
                    },
                  },
                ]
              : []),
          ],
        },
      ],
    }),
    dates: query.has('dates') ? { locale: 'en-GB' } : false,
    onSelect: ({ selecting, items: chosen }) => {
      select.textContent = selecting ? `Done (${chosen.length})` : 'Select';
    },
    onOpen: (index) => {
      show(index);
    },
  });
  const keeper = keepPlace({ name: PLACE, grid, ...(library && { header: library }) }, place);
  const open = place?.open ? grid.items.findIndex((item) => item.id === place.open) : -1;
  if (open >= 0) show(open, true);
  const select = button('Select', () => grid?.select(!grid.selecting));
  header.append(
    button('Shape', () => grid?.setShape(grid.shape === 'square' ? 'whole' : 'square')),
    button('−', () => grid?.zoom(1)),
    button('+', () => grid?.zoom(-1)),
    select,
  );
}

mountBackGesture({
  page,
  style: look === 'material' ? 'predictive' : 'slide',
  preview: () => before?.picture ?? null,
  enabled: () => !grid?.selecting,
  onBack: () => albums(before?.scroll ?? 0),
});
const last = Number(sessionStorage.getItem('demo-album'));
if (query.has('keep') && last) album(last, true);
else albums();
Object.assign(window, {
  demo: {
    get grid() {
      return grid;
    },
    get viewer() {
      return viewer;
    },
  },
});
