import { filePreview, pdfFile, textFile } from '../src/files/index.js';
import { lockName, readLock } from './locks.js';
import PHOTOS from './photos.json';
import { asset, icon } from './ui.js';

const all = PHOTOS.map(({ id, width, height, color, placeholder, by }) => ({
  f: id,
  w: width,
  h: height,
  c: color,
  p: placeholder,
  by,
}));
const P = Object.fromEntries(
  ['coast', 'autumn', 'night'].map((name) => [name, all.filter(({ f }) => f.startsWith(name))]),
);
// Samples. The ids are the ones Discord uses in its own documentation.
const PASSWORD = { rules: [{ kind: 'password', kept: true }] };
const FRIENDS = {
  rules: [
    { kind: 'password', kept: true },
    { kind: 'people', values: { ids: ['80351110224678912', '82198898841029460'] } },
  ],
};
const now = new Date();
/** In the afternoon, but never later than now: what someone adds comes first. */
const day = (n) =>
  new Date(Math.min(new Date(now.getFullYear(), now.getMonth(), now.getDate() - n, 14, 12), now - 6e4 * (n + 1)));
const views = [412, 96, 38, 1204, 7, 55, 260, 18, 0, 73, 149, 31];
let n = 0;
function files(album, title, from) {
  return P[album].map((p, i) => ({
    ...p,
    id: p.f,
    album: title,
    src: asset(`photos/${p.f}.webp`),
    small: asset(`photos/${p.f}-s.webp`),
    name: `${['harbour', 'line', 'palms', 'bay', 'van', 'breakers', 'tide', 'road', 'cafe', 'bridge', 'bench', 'ridge'][i % 12]}-${p.f.slice(-2)}.${i % 5 ? 'png' : 'jpeg'}`,
    date: day(from + Math.floor(i * 1.4)),
    views: views[n++ % views.length],
    size: (0.4 + ((i * 37) % 50) / 12).toFixed(1) + ' MB',
    video: (album === 'coast' && i === 12) || (album === 'night' && i === 0) ? '0:14' : null,
    ...(album === 'night' && { rules: FRIENDS, lock: lockName(FRIENDS) }),
  }));
}
const hue = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b),
    d = max - Math.min(r, g, b);
  if (!d) return 250;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return Math.round((h * 60 + 360 + 25) % 360); // close enough to the OKLCH hue
};
const first = {
  coast: files('coast', 'Down the coast', 0),
  autumn: files('autumn', 'Leaf season', 26),
  night: files('night', 'After dark', 44),
};
const EMPTY = { c: '#7d8590', src: 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg"/%3E' };
/** An album is whatever has its title, so adding, locking and deleting show up everywhere by themselves. */
const makeAlbum = (about) => ({
  ...about,
  get files() {
    return library.filter((f) => f.album === this.title && !f.gone && !f.archived);
  },
  get cover() {
    const chosen = store.covers[this.slug];
    return (
      this.files.find((f) => f.id === chosen) ?? this.files.find((f) => !f.paper) ?? { ...EMPTY, small: EMPTY.src }
    );
  },
  get hue() {
    return hue(this.cover.c);
  },
  get locked() {
    return this.files.length > 0 && this.files.every((f) => f.lock);
  },
  /** What visitors get to see of it: not the files that only open with their own link. */
  get shown() {
    return this.files.filter((f) => !f.secret);
  },
  get face() {
    const fits = this.shown.filter((f) => !f.paper && (this.locked || !f.lock));
    return fits.find((f) => f.id === store.covers[this.slug]) ?? fits[0] ?? { ...EMPTY, small: EMPTY.src };
  },
  /** `listed`, `link` or `hidden`. */
  get access() {
    return store.access[this.slug] ?? 'listed';
  },
  get secret() {
    return store.secrets[this.slug];
  },
});
const month = (n) => day(n).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

// What is in the pictures, as a stand-in for what the server will recognise by itself.
const SEEN = {
  coast: [
    'red boat sea water',
    'railway train tracks cliff beach',
    'palm trees beach',
    'coast bay sea from above',
    'old car van volkswagen street',
    'waves rocks sea',
    'dark sea water evening',
    'road wind turbines desert',
    'garden cafe chairs plants',
    'steel bridge',
    'two people couple bench',
    'person hiking mountains',
    'beach people sunset sea',
    'rocks sea coast',
    'bird seagull sky clouds',
    'footprints sand beach',
    'lake mountains grass',
    'puddle road sunset',
    'pier sea black white',
    'lake grass',
  ],
  autumn: [
    'autumn leaves yellow',
    'log wood leaves autumn',
    'grass reeds autumn',
    'bare tree park',
    'thistle flowers hills',
    'sunset field trees',
    'two dogs dachshunds grass',
    'nuts wood autumn',
    'field blue sky',
    'hills trees',
    'pink flowers blossom sky',
  ],
  night: [
    'concert lights crowd stage',
    'london bridge river night church',
    'rainy window car lights rain',
    'lightning storm night city',
    'concert tunnel silhouette hands',
    'desert dunes night',
    'stars night sky fence',
    'sunlight wood corridor',
    'tunnel light',
    'car tunnel driving',
  ],
};
for (const [slug, list] of Object.entries(first))
  list.forEach((f, i) => {
    f.seen = SEEN[slug][i] ?? '';
    f.video = null;
    f.fav = i % 5 === 1;
    f.stars = [0, 5, 3, 0, 4, 0, 5, 2, 0, 4][i % 10];
  });
const papers = [
  ['thumbs.py', '1.1 KB', 0],
  ['guide.pdf', '77 KB', 2],
  ['schema.sql', '0.7 KB', 3],
  ['swipe.js', '0.7 KB', 5],
  ['config.toml', '0.4 KB', 9],
  ['deploy.yaml', '0.3 KB', 12],
  ['photo.json', '0.2 KB', 20],
  ['views.csv', '0.2 KB', 28],
  ['notes.md', '0.2 KB', 40],
  ['hostile.html', '0.3 KB', 45],
].map(([name, size, ago], i) => ({
  id: name,
  name,
  size,
  paper: name.split('.').pop(),
  url: asset(`files/${name}`),
  w: 1,
  h: 1,
  c: '#e9e9ec',
  date: day(ago),
  views: 4 + i * 3,
  album: null,
  lock: null,
  seen: 'document file code text',
  stars: 0,
}));
// The first lines of the files, kept for the next load so that doesn't have to wait for them.
const STARTS = 'flickroll-demo:starts';
let starts = null;
try {
  starts = JSON.parse(sessionStorage.getItem(STARTS));
} catch {
  /* not kept */
}
if (!starts) {
  starts = Object.fromEntries(
    await Promise.all(
      papers
        .filter((f) => f.paper !== 'pdf')
        .map(async (f) => [f.name, (await (await fetch(f.url)).text()).slice(0, 900)]),
    ),
  );
  try {
    sessionStorage.setItem(STARTS, JSON.stringify(starts));
  } catch {
    /* full */
  }
}
const MOVE = {
  'v-bunny': ['bunny.mp4', 'rabbit animation cartoon grass', '2.0 MB', 10, 2],
  'v-sintel': ['sintel.mp4', 'animation film snow', '2.0 MB', 10, 14],
  'g-hop': ['bunny-hop.gif', 'rabbit animation cartoon', '2.1 MB', 3, 1],
};
const moving = all
  .filter(({ f }) => MOVE[f])
  .map((m, i) => {
    const [name, seen, size, seconds, from] = MOVE[m.f],
      at = asset(`photos/${m.f}`);
    const kind = m.f[0] === 'v' ? 'video' : 'gif';
    return {
      ...m,
      kind,
      id: m.f,
      name,
      seen,
      size,
      seconds,
      date: day(from),
      views: 20 + i * 31,
      album: null,
      lock: null,
      fav: i === 0,
      stars: [5, 0, 4][i],
      src: `${at}.webp`,
      small: kind === 'video' ? `${at}-s.webp` : `${at}.webp`,
      frames: { src: `${at}-f.webp` },
      ...(kind === 'video'
        ? { video: `${at}.mp4`, preview: `${at}-p.mp4`, duration: '0:10' }
        : { gif: `${at}.gif`, duration: 'GIF' }),
    };
  });
first.coast[4].album = null;
Object.assign(first.coast[9], { rules: PASSWORD, lock: lockName(PASSWORD) });
/** Everything there is, with what is in the trash. */
export const library = [...Object.values(first).flat(), ...papers, ...moving].sort((a, b) => b.date - a.date);
/** Everything that isn't in the trash or the archive. */
export const live = () => library.filter((f) => !f.gone && !f.archived);
/** Put away: out of sight, but it still opens with its link. */
export const archived = () => library.filter((f) => !f.gone && f.archived);
export const there = () => library.filter((f) => !f.gone);

// What you do here stays on this device: marks on files, and everything else in one store.
const keep = (name, value) => {
  try {
    localStorage.setItem(`flickroll-demo:${name}`, JSON.stringify(value));
  } catch {
    /* not kept */
  }
};
const kept = (name) => {
  try {
    return JSON.parse(localStorage.getItem(`flickroll-demo:${name}`));
  } catch {
    return null;
  }
};
const marks = kept('marks') ?? {};
const byId = new Map(library.map((f) => [f.id, f]));
for (const f of library) {
  Object.assign(f, marks[f.id]);
  if (f.rules) f.rules = readLock(f.rules);
}
export function mark(f, change) {
  Object.assign(f, change);
  // Pages work with copies, so the original has to know too.
  Object.assign(byId.get(f.id) ?? {}, change);
  marks[f.id] = { ...marks[f.id], ...change };
  keep('marks', marks);
}
const ago = (hours) => Date.now() - hours * 3600e3;
export const store = {
  albums: [],
  access: {},
  secrets: {},
  solved: [],
  locks: [],
  covers: {},
  links: [
    { id: 'l1', what: 'Down the coast', ends: ago(-24 * 6), opens: 12, most: 25 },
    { id: 'l2', what: 'After dark', ends: ago(-20), opens: 3, most: 5 },
    { id: 'l3', what: 'guide.pdf', ends: null, opens: 41, most: null },
  ],
  log: [
    { icon: 'eye', text: 'bay-04.png was opened 38 times', at: ago(2) },
    { icon: 'log-in', text: 'Someone opened After dark with the password', at: ago(5) },
    { icon: 'link', text: 'A private link to After dark was made', at: ago(27) },
    { icon: 'upload', text: '14 files were uploaded', at: ago(50) },
    { icon: 'lock', text: 'After dark was locked', at: ago(75) },
  ],
  ...kept('store'),
};
// Someone who was here before may not have the newer ones yet.
store.prefs = {
  keepDownload: false,
  confirm: true,
  dates: true,
  details: true,
  zoomIn: true,
  zoomOut: true,
  pull: true,
  ends: true,
  autoplay: true,
  strip: true,
  ...store.prefs,
};
export const save = () => keep('store', store);
export function log(icon, text) {
  store.log = [{ icon, text, at: Date.now() }, ...store.log].slice(0, 40);
  save();
}
export function startOver() {
  for (const key of Object.keys(localStorage)) if (key.startsWith('flickroll-demo:')) localStorage.removeItem(key);
  sessionStorage.clear();
}

export const albums = [
  {
    slug: 'coast',
    title: 'Down the coast',
    about: 'Four days on the old road, stopping whenever the sea showed up.',
    when: month(20),
    focus: '22%',
  },
  {
    slug: 'autumn',
    title: 'Leaf season',
    about: 'Every walk between the first yellow leaf and the last one.',
    when: month(38),
  },
  { slug: 'night', title: 'After dark', about: 'Late shows and later walks home.', when: month(52) },
  ...store.albums,
].map(makeAlbum);
export function addAlbum(title) {
  const slug = `${
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'album'
  }-${Date.now().toString(36)}`;
  const about = { slug, title, about: 'A new album.', when: month(0) };
  store.albums.push(about);
  save();
  const made = makeAlbum(about);
  albums.push(made);
  return made;
}
/** Pictures you add yourself. They never leave the browser, so they are gone after a reload. */
export async function add(file, about = {}) {
  const src = URL.createObjectURL(file);
  const image = Object.assign(new Image(), { src });
  await image.decode();
  const dot = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d');
  dot.drawImage(image, 0, 0, 1, 1);
  const c = `#${[...dot.getImageData(0, 0, 1, 1).data]
    .slice(0, 3)
    .map((n) => n.toString(16).padStart(2, '0'))
    .join('')}`;
  const size = file.size > 1024 ** 2 ? `${(file.size / 1024 ** 2).toFixed(1)} MB` : `${Math.ceil(file.size / 1024)} KB`;
  const made = {
    id: `own-${crypto.randomUUID()}`,
    name: file.name,
    src,
    small: src,
    w: image.naturalWidth,
    h: image.naturalHeight,
    c,
    size,
    date: new Date(),
    views: 0,
    album: null,
    lock: null,
    fav: false,
    stars: 0,
    seen: '',
    ...about,
  };
  library.unshift(made);
  byId.set(made.id, made);
}
export const bytes = (f) => {
  const [n, u] = f.size.split(' ');
  return n * { KB: 1024, MB: 1024 ** 2 }[u];
};

const hsl = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255),
    M = Math.max(r, g, b),
    m = Math.min(r, g, b),
    d = M - m,
    l = (M + m) / 2;
  return {
    h: d ? ((M === r ? (g - b) / d + 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60) % 360 : 0,
    s: d ? d / (1 - Math.abs(2 * l - 1)) : 0,
    l,
  };
};
const hued = (from, to) => (f) => {
  const { h, s } = hsl(f.c);
  return !f.paper && s > 0.18 && (from < to ? h >= from && h < to : h >= from || h < to);
};
const svg = (d) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const heart = svg(
  '<path d="M12 20s-7.500-4.600-7.500-10.200A4.300 4.300 0 0 1 12 7.200a4.300 4.300 0 0 1 7.500 2.600C19.500 15.400 12 20 12 20z"/>',
);
const star = svg('<path d="m12 4 2.500 5.100 5.600.8-4 4 .9 5.600-5-2.700-5 2.700.9-5.600-4-4 5.600-.8z"/>');
const shape = (f) => f.w / f.h;
export const filters = [
  { id: 'fav', label: 'Favourites', icon: heart, words: ['favorite', 'liked', 'loved'], test: (f) => f.fav },
  {
    id: 'kind',
    label: 'Type',
    icon: svg('<rect x="3.500" y="5" width="17" height="14" rx="3"/><path d="m4 16 4.500-4.500 4 4 2.500-2.500 5 5"/>'),
    options: [
      { id: 'picture', label: 'Pictures', test: (f) => !f.paper && !f.kind },
      { id: 'video', label: 'Videos', words: ['video', 'clip', 'film', 'movie'], test: (f) => f.kind === 'video' },
      { id: 'gif', label: 'GIFs', words: ['gif', 'animation'], test: (f) => f.kind === 'gif' },
      {
        id: 'code',
        label: 'Code',
        words: ['python', 'javascript', 'sql', 'script'],
        test: (f) => ['py', 'js', 'sql', 'toml', 'yaml', 'json', 'html'].includes(f.paper),
      },
      { id: 'pdf', label: 'PDFs', words: ['pdf'], test: (f) => f.paper === 'pdf' },
      { id: 'paper', label: 'Documents', words: ['document', 'text file'], test: (f) => f.paper },
    ],
  },
  {
    id: 'stars',
    label: 'Rating',
    icon: star,
    options: [
      ...[5, 4, 3, 2, 1].map((n) => ({
        id: `${n}`,
        label: '★'.repeat(n),
        words: [`${n} star`, `${n} stars`],
        test: (f) => f.stars === n,
      })),
      { id: '0', label: 'Unrated', test: (f) => !f.stars },
    ],
  },
  {
    id: 'colour',
    label: 'Colour',
    icon: svg('<circle cx="12" cy="12" r="8.500"/><path d="M12 3.500v17M3.500 12h17"/>'),
    options: [
      { id: 'red', label: 'Red', color: '#e5484d', test: hued(340, 18) },
      { id: 'orange', label: 'Orange', color: '#f08a24', test: hued(18, 42) },
      { id: 'yellow', label: 'Yellow', color: '#f2c53d', test: hued(42, 68) },
      { id: 'green', label: 'Green', color: '#46a758', test: hued(68, 160) },
      { id: 'teal', label: 'Teal', color: '#2ba7a4', test: hued(160, 195) },
      { id: 'blue', label: 'Blue', color: '#3b82f6', test: hued(195, 255) },
      { id: 'purple', label: 'Purple', color: '#9a5bd6', words: ['violet', 'pink'], test: hued(255, 340) },
      {
        id: 'grey',
        label: 'Grey',
        color: '#8d8d95',
        words: ['gray', 'black and white'],
        test: (f) => !f.paper && hsl(f.c).s <= 0.18,
      },
    ],
  },
  {
    id: 'album',
    label: 'Album',
    icon: svg('<rect x="4" y="8" width="16" height="12" rx="2.500"/><path d="M6.500 5h11"/>'),
    get options() {
      return albums.map((a) => ({ id: a.slug, label: a.title, test: (f) => f.album === a.title }));
    },
  },
  {
    id: 'loose',
    label: 'Not in an album',
    icon: svg(
      '<path d="m4 4 16 16M9 8h8.500A2.500 2.500 0 0 1 20 10.500V16M17 20H6.500A2.500 2.500 0 0 1 4 17.500v-7"/>',
    ),
    words: ['without an album', 'no album'],
    test: (f) => !f.album,
  },
  {
    id: 'locked',
    label: 'Locked',
    icon: svg('<rect x="5" y="11" width="14" height="9" rx="2.500"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'),
    words: ['private', 'protected'],
    test: (f) => f.lock,
  },
  {
    id: 'link',
    label: 'Link only',
    icon: svg(
      '<path d="M10 13a5 5 0 0 0 7.500.5l3-3a5 5 0 0 0-7-7l-1.500 1.500M14 11a5 5 0 0 0-7.500-.5l-3 3a5 5 0 0 0 7 7l1.500-1.500"/>',
    ),
    words: ['unlisted', 'secret link'],
    test: (f) => f.secret,
  },
  {
    id: 'shape',
    label: 'Shape',
    icon: svg('<rect x="3.500" y="8" width="17" height="8" rx="2"/>'),
    options: [
      { id: 'wide', label: 'Landscape', words: ['wide', 'horizontal'], test: (f) => !f.paper && shape(f) > 1.1 },
      { id: 'tall', label: 'Portrait', words: ['tall', 'vertical'], test: (f) => !f.paper && shape(f) < 0.9 },
      { id: 'square', label: 'Square', test: (f) => !f.paper && shape(f) >= 0.9 && shape(f) <= 1.1 },
    ],
  },
  {
    id: 'views',
    label: 'Views',
    icon: svg(
      '<path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12z"/><circle cx="12" cy="12" r="2.800"/>',
    ),
    many: false,
    options: [
      { id: 'never', label: 'Never opened', words: ['unseen'], test: (f) => !f.views },
      { id: 'some', label: 'Over 50', test: (f) => f.views > 50 },
      { id: 'many', label: 'Over 250', words: ['popular'], test: (f) => f.views > 250 },
    ],
  },
];
export const sorts = [
  { id: 'new', label: 'Newest first', compare: (a, b) => b.date - a.date },
  { id: 'old', label: 'Oldest first', compare: (a, b) => a.date - b.date },
  { id: 'views', label: 'Most viewed', compare: (a, b) => b.views - a.views },
  { id: 'size', label: 'Largest first', compare: (a, b) => bytes(b) - bytes(a) },
  { id: 'name', label: 'Name', compare: (a, b) => a.name.localeCompare(b.name) },
];

// What Flickroll needs to know about each file.
const worker = asset('pdf.worker.js');
const read = (f) =>
  f.paper === 'pdf'
    ? pdfFile({ url: f.url, name: f.name, worker, load: () => import('pdfjs-dist') })
    : textFile({ url: f.url, name: f.name });
const pdfTile = (f) => {
  const t = document.createElement('span');
  t.className = 'flk-paper pdf-tile';
  const n = document.createElement('span');
  n.className = 'flk-paper-name';
  n.textContent = f.name;
  t.append(n);
  return t;
};
const badge = (f) => () => {
  const what = f.lock
    ? icon('lock')
    : f.secret
      ? icon('link')
      : f.fav
        ? heart.replace('fill="none"', 'fill="currentColor"')
        : '';
  if (!what) return null;
  const t = document.createElement('template');
  t.innerHTML = what;
  return t.content.firstChild;
};
export const photo = (f, manage = true) => ({
  ...f,
  ...marks[f.id],
  thumb: f.small,
  width: f.paper ? 78 : f.w,
  height: f.paper ? 100 : f.h,
  alt: f.name,
  color: f.c,
  placeholder: f.p,
  ...(manage && {
    badge() {
      return badge(this)();
    },
  }),
  ...(f.paper && {
    render: () => (f.paper === 'pdf' ? pdfTile(f) : filePreview(f.name, starts[f.name])),
    document: read(f),
    src: '',
  }),
});
