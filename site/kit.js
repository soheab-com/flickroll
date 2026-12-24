// What the docs and the builder share: sample pictures, controls, and coloured code.
import photos from '../demo/photos.json';
import { asset } from '../demo/ui.js';
import { tokens } from '../src/files/index.js';

const byId = new Map(photos.map((photo) => [photo.id, photo]));
export const picture = (id) => {
  const { width, height, color, placeholder, seen } = byId.get(id);
  const at = asset(`photos/${id}`);
  const base = { id, width, height, color, placeholder, src: `${at}.webp`, thumb: `${at}-s.webp`, alt: seen };
  if (id.startsWith('v-'))
    return { ...base, video: `${at}.mp4`, preview: `${at}-p.mp4`, frames: { src: `${at}-f.webp` }, duration: '0:10' };
  if (id.startsWith('g-'))
    return { ...base, thumb: base.src, gif: `${at}.gif`, frames: { src: `${at}-f.webp` }, duration: 'GIF' };
  return base;
};

/** The pictures with dates and sizes, for filters and search. */
export const dated = () =>
  photos.map(({ id }, i) => ({
    ...picture(id),
    date: new Date(Date.now() - i * 1.7 * 864e5),
    bytes: (0.6 + ((i * 37) % 50) / 11) * 1024 ** 2,
    loved: i % 6 === 1,
  }));
export const exampleFilters = [
  { id: 'loved', label: 'Favourites', words: ['loved', 'liked'], test: (photo) => photo.loved },
  {
    id: 'kind',
    label: 'Type',
    options: [
      { id: 'picture', label: 'Pictures', words: ['photos'], test: (photo) => !photo.video && !photo.gif },
      { id: 'video', label: 'Videos', test: (photo) => Boolean(photo.video) },
      { id: 'gif', label: 'GIFs', test: (photo) => Boolean(photo.gif) },
    ],
  },
  { id: 'tall', label: 'Portrait', words: ['tall'], test: (photo) => photo.height > photo.width },
];

// Controls of the playgrounds, and code that changes with them -----------------------------------------------------------
export function knob(label, control, tag = 'label') {
  const made = document.createElement(tag);
  made.className = 'knob';
  made.append(Object.assign(document.createElement('span'), { textContent: label }), control);
  return made;
}
export function choice(label, options, now, change) {
  const seg = document.createElement('span');
  seg.className = 'seg';
  seg.setAttribute('role', 'group');
  seg.setAttribute('aria-label', label);
  for (const [value, text] of options) {
    const button = Object.assign(document.createElement('button'), { type: 'button', textContent: text });
    button.setAttribute('aria-pressed', String(value === now));
    button.addEventListener('click', () => {
      for (const other of seg.children) other.setAttribute('aria-pressed', String(other === button));
      change(value);
    });
    seg.append(button);
  }
  return knob(label, seg, 'div');
}
export function range(label, min, max, now, change) {
  const input = document.createElement('input');
  Object.assign(input, { type: 'range', min, max, value: now });
  input.addEventListener('input', () => change(Number(input.value)));
  return knob(label, input);
}
export function check(label, now, change) {
  const input = Object.assign(document.createElement('input'), { type: 'checkbox', checked: now });
  input.addEventListener('change', () => change(input.checked));
  return knob(label, input);
}
/** Puts coloured code in an element. */
export function writeCode(place, text, language) {
  const made = [];
  let last = 0;
  for (const [from, to, kind] of tokens(text, language)) {
    made.push(
      text.slice(last, from),
      Object.assign(document.createElement('i'), { className: `c-${kind}`, textContent: text.slice(from, to) }),
    );
    last = to;
  }
  place.replaceChildren(...made, text.slice(last));
}

/** Copy buttons next to code. */
export function copyButtons() {
  for (const button of document.querySelectorAll('.copy'))
    button.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(button.previousElementSibling.textContent);
        button.textContent = 'Copied';
      } catch {
        button.textContent = 'Select it instead';
      }
      setTimeout(() => {
        button.textContent = 'Copy';
      }, 1600);
    });
}
