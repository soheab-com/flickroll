// What can be chosen in the builder, and how that is kept in the link.

export const defaults = {
  look: 'glass',
  colors: false,
  accent: '#d6336c',
  surface: '#fff5f8',
  ink: '#3a0f1f',
  shape: 'square',
  step: 1,
  gap: 2,
  dates: true,
  header: true,
  title: 'Library',
  filters: true,
  sorts: true,
  search: false,
  edges: 'blur',
  selectable: true,
  pinch: true,
  zoomToOpen: true,
  menu: true,
  info: true,
  infoOpen: false,
  favourite: true,
  remove: true,
  ask: true,
  zoomToClose: true,
  pullToClose: true,
  swipeToClose: true,
  maxZoom: 4,
  autoplay: true,
  filmstrip: true,
  float: false,
  capture: false,
  bounce: 0,
  haptics: true,
  remember: false,
  back: 'none',
};

export const groups = [
  {
    title: 'Look',
    open: true,
    items: [
      [
        'look',
        'Look',
        'choice',
        [
          ['glass', 'Liquid Glass'],
          ['material', 'Material'],
        ],
      ],
      ['colors', 'Colours of your own', 'check'],
      ['accent', 'Accent', 'color', null, (c) => c.colors],
      ['surface', 'Background', 'color', null, (c) => c.colors],
      ['ink', 'Text', 'color', null, (c) => c.colors],
    ],
  },
  {
    title: 'Grid',
    open: true,
    items: [
      [
        'shape',
        'Shape',
        'choice',
        [
          ['square', 'Squares'],
          ['whole', 'Whole'],
        ],
      ],
      ['step', 'Size', 'range', [0, 3], null, (value) => 3 - value],
      ['gap', 'Space', 'range', [0, 16]],
      ['dates', 'Dates between them', 'check'],
      ['pinch', 'Pinch for another size', 'check'],
      ['zoomToOpen', 'Zoom in to open a picture', 'check', null, (c) => c.pinch],
      ['selectable', 'Selecting', 'check'],
      ['menu', 'A menu when you hold one', 'check'],
    ],
  },
  {
    title: 'Header',
    items: [
      ['header', 'A header on top', 'check'],
      ['title', 'Title', 'text', null, (c) => c.header],
      ['filters', 'Filters', 'check', null, (c) => c.header],
      ['sorts', 'Sorting', 'check', null, (c) => c.header],
      ['search', 'Search in a sentence', 'check', null, (c) => c.header && c.filters],
      [
        'edges',
        'Status bar',
        'choice',
        [
          ['blur', 'Blur'],
          ['color', 'Colour'],
          ['plain', 'Plain'],
        ],
        (c) => c.header,
      ],
    ],
  },
  {
    title: 'Viewer',
    items: [
      ['info', 'Details, by swiping up', 'check'],
      ['infoOpen', 'Beside the picture on wide screens', 'check', null, (c) => c.info],
      ['favourite', 'Favourites', 'check'],
      ['remove', 'Deleting', 'check'],
      ['ask', 'Ask before deleting', 'check', null, (c) => c.remove],
      ['maxZoom', 'Zooms in up to', 'range', [1, 8]],
      ['zoomToClose', 'Zoom out to go back', 'check'],
      ['pullToClose', 'Pull down to go back', 'check'],
      ['swipeToClose', 'Swipe past the last to go back', 'check'],
      ['filmstrip', 'Filmstrip', 'check'],
      ['autoplay', 'Play videos by themselves', 'check'],
      ['float', 'Picture in picture', 'check'],
      ['capture', 'Save a frame of a video', 'check'],
      ['bounce', 'Bounce', 'range', [0, 10]],
    ],
  },
  {
    title: 'On a phone',
    items: [
      ['haptics', 'Ticks under the finger', 'check'],
      ['remember', 'Come back to the same place', 'check'],
      [
        'back',
        'Swipe back',
        'choice',
        [
          ['none', 'No'],
          ['slide', 'Like iOS'],
          ['predictive', 'Like Android'],
        ],
      ],
    ],
  },
];

/** Only what differs from the defaults goes in the link. */
export function encode(config) {
  const changed = Object.fromEntries(Object.entries(config).filter(([key, value]) => value !== defaults[key]));
  if (!Object.keys(changed).length) return '';
  return btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(changed))));
}
const choices = new Map(
  groups.flatMap(({ items }) =>
    items.filter(([, , type]) => type === 'choice').map(([key, , , list]) => [key, list.map(([id]) => id)]),
  ),
);
const ranges = new Map(
  groups.flatMap(({ items }) => items.filter(([, , type]) => type === 'range').map(([key, , , list]) => [key, list])),
);
/** Links can come from anyone, so only values that could have been chosen here are taken. */
export function decode(text) {
  const config = { ...defaults };
  if (!text) return config;
  try {
    const bytes = Uint8Array.from(atob(text), (char) => char.charCodeAt(0));
    const given = JSON.parse(new TextDecoder().decode(bytes));
    for (const key of Object.keys(defaults)) {
      const value = given[key];
      if (typeof value !== typeof defaults[key]) continue;
      if (choices.has(key) && !choices.get(key).includes(value)) continue;
      if (ranges.has(key) && !(Number.isInteger(value) && value >= ranges.get(key)[0] && value <= ranges.get(key)[1]))
        continue;
      if (['accent', 'surface', 'ink'].includes(key) && !/^#[\da-f]{6}$/i.test(value)) continue;
      config[key] = key === 'title' ? value.slice(0, 40) : value;
    }
  } catch {
    // Not a link of ours.
  }
  return config;
}
