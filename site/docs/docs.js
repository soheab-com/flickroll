// The live examples, the contents, and the copy buttons.
import photos from '../../demo/photos.json';
import { asset } from '../../demo/ui.js';
import { filePreview, textFile, tokens } from '../../src/files/index.js';
import {
  confirmFrom,
  icons,
  matchesQuery,
  mountGrid,
  mountHeader,
  openViewer,
  readQuery,
  setHaptics,
  tick,
} from '../../src/index.js';

const root = document.documentElement;
let look = root.dataset.look === 'material' ? 'material' : 'glass';
const byId = new Map(photos.map((photo) => [photo.id, photo]));
const picture = (id) => {
  const { width, height, color, placeholder, seen } = byId.get(id);
  const at = asset(`photos/${id}`);
  const base = { id, width, height, color, placeholder, src: `${at}.webp`, thumb: `${at}-s.webp`, alt: seen };
  if (id.startsWith('v-'))
    return { ...base, video: `${at}.mp4`, preview: `${at}-p.mp4`, frames: { src: `${at}-f.webp` }, duration: '0:10' };
  if (id.startsWith('g-'))
    return { ...base, thumb: base.src, gif: `${at}.gif`, frames: { src: `${at}-f.webp` }, duration: 'GIF' };
  return base;
};
const text = async (name) => {
  const url = asset(`files/${name}`);
  const start = (await (await fetch(url)).text()).slice(0, 900);
  return {
    id: name,
    src: '',
    width: 3,
    height: 4,
    alt: name,
    render: () => filePreview(name, start),
    document: textFile({ url, name }),
  };
};

/** The pictures with dates and sizes, for filters and search. */
const dated = () =>
  photos.map(({ id }, i) => ({
    ...picture(id),
    date: new Date(Date.now() - i * 1.7 * 864e5),
    bytes: (0.6 + ((i * 37) % 50) / 11) * 1024 ** 2,
    loved: i % 6 === 1,
  }));
const exampleFilters = [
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

const grids = new Set();
function show(figure, items, options = {}) {
  const box = document.createElement('div');
  box.className = 'box';
  figure.prepend(box);
  const grid = mountGrid(box, {
    items,
    look: options.look ?? look,
    onOpen: (index) => openViewer(grid, { index, look: options.look ?? look, ...options.viewer }),
    ...options.grid,
  });
  grids.add(grid);
  return grid;
}
const examples = {
  library(figure) {
    const ids = photos.filter(({ id }) => !/^[vg]-/.test(id)).map(({ id }) => id);
    show(figure, ids.map(picture), { grid: { selectable: true } });
  },
  menu(figure) {
    const loved = new Set(['coast-05']);
    const items = ['coast-05', 'autumn-07', 'coast-02', 'autumn-11', 'coast-08', 'night-02'].map(picture);
    for (const item of items)
      item.badge = () => {
        if (!loved.has(item.id)) return null;
        const mark = document.createElement('span');
        mark.innerHTML = icons.heart.replace('fill="none"', 'fill="currentColor"');
        return mark.firstChild;
      };
    const menu = (chosen, tile) => [
      {
        many: false,
        choices: [
          {
            label: 'Favourite',
            icon: icons.heart,
            closes: true,
            pick() {
              const all = chosen.every(({ id }) => loved.has(id));
              for (const { id } of chosen) all ? loved.delete(id) : loved.add(id);
              grid.redraw(chosen.map(({ id }) => id));
            },
          },
          {
            label: 'Delete',
            icon: icons.bin,
            danger: true,
            closes: true,
            async pick() {
              if (
                await confirmFrom(tile, {
                  message: 'It’s back after a reload.',
                  action: 'Delete',
                  look,
                  spot: 'beside',
                })
              )
                grid.setItems(grid.items.filter((item) => !chosen.includes(item)));
            },
          },
        ],
      },
    ];
    const grid = show(figure, items, { grid: { menu, selectable: true } });
  },
  moving: (figure) => show(figure, ['v-bunny', 'g-hop'].map(picture), { grid: { shape: 'whole' } }),
  async files(figure) {
    // The room it takes, while the files are on their way.
    figure.style.paddingTop = `${figure.clientWidth / (figure.clientWidth < 700 ? 3 : 4)}px`;
    const files = await Promise.all(['thumbs.py', 'schema.sql', 'config.toml'].map(text));
    figure.style.paddingTop = '';
    show(figure, files);
  },
  playground(figure) {
    const set = { look, shape: 'square', step: 1, gap: 2, dates: true, selectable: true };
    let grid = null;
    const code = codeFor('playground');
    const draw = () => {
      const lines = [
        `look: '${set.look}',`,
        `shape: '${set.shape}',`,
        `step: ${set.step},${set.step === 0 ? '          // the largest pictures' : ''}`,
        `gap: ${set.gap},`,
        ...(set.dates ? ['dates: true,'] : []),
        ...(set.selectable ? ['selectable: true,'] : []),
      ];
      code(
        `const grid = mountGrid(host, {\n  items,\n${lines.map((line) => `  ${line}`).join('\n')}\n  onOpen: (index) => openViewer(grid, { index, look: '${set.look}' }),\n});`,
        'ts',
      );
    };
    const build = () => {
      if (grid) {
        grids.delete(grid);
        grid.destroy();
        figure.querySelector('.box').remove();
      }
      const { step, shape, gap, dates, selectable } = set;
      grid = show(figure, dated(), { look: set.look, grid: { step, shape, gap, dates, selectable } });
      // It has a look of its own.
      grids.delete(grid);
      draw();
    };
    knobs(figure, [
      choice(
        'Look',
        [
          ['glass', 'Liquid Glass'],
          ['material', 'Material'],
        ],
        set.look,
        (value) => {
          set.look = value;
          grid.setLook({ look: value, gap: set.gap });
          draw();
        },
      ),
      choice(
        'Shape',
        [
          ['square', 'Squares'],
          ['whole', 'Whole pictures'],
        ],
        set.shape,
        (value) => {
          set.shape = value;
          grid.setShape(value);
          draw();
        },
      ),
      range('Size', 0, 3, 3 - set.step, (value) => {
        const step = 3 - value;
        while (grid.step !== step && grid.step >= 0) {
          const before = grid.step;
          grid.zoom(step > before ? 1 : -1);
          if (grid.step === before) break;
        }
        set.step = grid.step;
        draw();
      }),
      range('Space', 0, 16, set.gap, (value) => {
        set.gap = value;
        grid.setLook({ look: set.look, gap: value });
        draw();
      }),
      check('Dates', set.dates, (on) => {
        set.dates = on;
        build();
      }),
      check('Selecting', set.selectable, (on) => {
        set.selectable = on;
        build();
      }),
    ]);
    build();
  },
  trainer(figure) {
    const touch = matchMedia('(pointer: coarse)').matches;
    const moves = {
      open: ['Open a picture', 'Click one'],
      next: ['Swipe to the next one', 'Go on with the arrow keys'],
      info: ['Swipe up for the details', 'Open the details with the button'],
      zoom: ['Double-tap to zoom in', 'Double-click to zoom in'],
      close: ['Pull it down to put it back', 'Close it with Escape'],
    };
    const list = figure.querySelector('.moves');
    const score = figure.querySelector('.score');
    const todo = new Map(
      Object.entries(moves).map(([id, [hand, mouse]]) => {
        const item = document.createElement('li');
        item.textContent = touch ? hand : mouse;
        list.append(item);
        return [id, item];
      }),
    );
    const did = (id) => {
      const item = todo.get(id);
      if (!item || item.classList.contains('done')) return;
      item.classList.add('done');
      tick('success');
      const left = [...todo.values()].filter((other) => !other.classList.contains('done')).length;
      score.textContent = left ? `${5 - left} of 5` : 'That’s all of them. You know the viewer now.';
    };
    score.textContent = '0 of 5';
    const items = ['autumn-11', 'coast-01', 'night-04', 'coast-17', 'autumn-06', 'coast-05'].map(picture);
    const grid = show(figure, items, { grid: { shape: 'whole', onOpen: open } });
    function open(index) {
      did('open');
      const viewer = openViewer(grid, {
        index,
        look,
        info: (photo) => {
          const facts = document.createElement('div');
          facts.className = 'facts';
          facts.append(
            Object.assign(document.createElement('b'), { textContent: photo.alt }),
            `${photo.width} × ${photo.height}. This can be any element of yours.`,
          );
          return facts;
        },
        onIndex: (at) => at !== index && did('next'),
        onClose() {
          watch.disconnect();
          did('close');
        },
      });
      const watch = new MutationObserver(() => {
        const { classList } = viewer.element;
        if (classList.contains('flk-informed') || classList.contains('flk-sided')) did('info');
      });
      watch.observe(viewer.element, { attributes: true });
      viewer.element.addEventListener('dblclick', () => did('zoom'));
      let last = 0;
      viewer.element.addEventListener('pointerup', ({ timeStamp }) => {
        if (timeStamp - last < 300 && !viewer.element.classList.contains('flk-moving')) setTimeout(did, 60, 'zoom');
        last = timeStamp;
      });
    }
  },
  header(figure) {
    const items = dated();
    const box = document.createElement('div');
    box.className = 'box';
    figure.prepend(box);
    let grid = null;
    const header = mountHeader(box, {
      title: 'Library',
      items,
      look,
      filters: exampleFilters,
      sorts: [
        { id: 'new', label: 'Newest first', compare: (a, b) => b.date - a.date },
        { id: 'old', label: 'Oldest first', compare: (a, b) => a.date - b.date },
      ],
      onChange: (left) => grid.setItems(left),
    });
    grid = mountGrid(box, {
      items: header.items,
      look,
      step: 2,
      onView: (seen) => header.view(seen),
      onOpen: (index) => openViewer(grid, { index, look }),
    });
    grids.add({
      setLook(next) {
        header.setLook(next.look);
        grid.setLook(next);
      },
    });
  },
  search(figure) {
    const input = figure.querySelector('input');
    const output = figure.querySelector('output');
    const all = dated();
    const grid = show(figure, all, { grid: { step: 2 } });
    figure.append(figure.querySelector('.box'));
    const read = () => {
      const query = readQuery(input.value, exampleFilters);
      const { state, date, size, length, words } = query;
      const names = Object.entries(state).flatMap(([id, on]) => {
        const filter = exampleFilters.find((other) => other.id === id);
        return filter.options
          ? filter.options.filter((option) => on.includes(option.id)).map(({ label }) => label)
          : [filter.label];
      });
      const parts = [...names, date?.label, size?.label, length?.label].filter(Boolean);
      const found = all.filter(
        (photo) =>
          matchesQuery(photo, query, { text: (item) => item.alt, bytes: (item) => item.bytes }) &&
          exampleFilters.every((filter) => {
            const on = state[filter.id];
            if (!on) return true;
            return filter.options
              ? filter.options.some((option) => on.includes(option.id) && option.test(photo))
              : filter.test(photo);
          }),
      );
      grid.setItems(found);
      output.replaceChildren(
        ...parts.map((part) => Object.assign(document.createElement('span'), { textContent: part })),
        ...words.map((word) =>
          Object.assign(document.createElement('span'), { className: 'word', textContent: `“${word}”` }),
        ),
        Object.assign(document.createElement('em'), {
          textContent: found.length === 1 ? '1 picture' : `${found.length || 'No'} pictures`,
        }),
      );
    };
    for (const idea of ['pictures from last month', 'sea over 2 mb', 'favourites this week', 'gifs', 'dogs']) {
      const button = Object.assign(document.createElement('button'), { type: 'button', textContent: idea });
      button.addEventListener('click', () => {
        input.value = idea;
        read();
      });
      figure.querySelector('.ideas').append(button);
    }
    input.addEventListener('input', read);
    read();
  },
  ticks(figure) {
    const works = typeof navigator.vibrate === 'function' || 'switch' in HTMLInputElement.prototype;
    const phone = matchMedia('(pointer: coarse)').matches;
    const note = figure.querySelector('p');
    note.textContent =
      works && phone
        ? 'Tap them to feel the difference. On an iPhone they all feel the same.'
        : 'Open this page on a phone to feel them.';
    for (const kind of ['light', 'medium', 'heavy', 'success']) {
      const button = Object.assign(document.createElement('button'), {
        type: 'button',
        textContent: `tick('${kind}')`,
      });
      button.addEventListener('click', () => tick(kind));
      figure.querySelector('.ticks').append(button);
    }
    const off = check('Haptics on', true, setHaptics);
    figure.querySelector('.ticks').append(off);
  },
  theme(figure) {
    const dark = matchMedia('(prefers-color-scheme: dark)').matches;
    const set = {
      '--flk-accent': '#d6336c',
      '--flk-on-accent': '#ffffff',
      '--flk-surface': dark ? '#1d1016' : '#fff5f8',
      '--flk-ink': dark ? '#ffe9f0' : '#3a0f1f',
      '--flk-raised': dark ? '#3a2029' : '#fbdde7',
    };
    const code = codeFor('theme');
    const draw = () => {
      for (const [name, value] of Object.entries(set)) figure.style.setProperty(name, value);
      code(
        `:root {\n${Object.entries(set)
          .map(([name, value]) => `  ${name}: ${value};`)
          .join('\n')}\n}`,
        'css',
      );
    };
    const box = document.createElement('div');
    box.className = 'box';
    figure.prepend(box);
    let grid = null;
    const header = mountHeader(box, {
      title: 'Yours',
      items: dated().slice(0, 12),
      look,
      filters: exampleFilters,
      onChange: (left) => grid.setItems(left),
    });
    grid = mountGrid(box, {
      items: header.items,
      look,
      selectable: true,
      onView: (seen) => header.view(seen),
      onOpen: (index) => openViewer(grid, { index, look }),
    });
    grid.setSelected([grid.items[0].id, grid.items[4].id]);
    grids.add({
      setLook(next) {
        header.setLook(next.look);
        grid.setLook(next);
      },
    });
    const names = {
      '--flk-accent': 'Accent',
      '--flk-on-accent': 'On accent',
      '--flk-surface': 'Surface',
      '--flk-ink': 'Text',
      '--flk-raised': 'Buttons',
    };
    knobs(
      figure,
      Object.entries(names).map(([name, label]) => {
        const input = Object.assign(document.createElement('input'), { type: 'color', value: set[name] });
        input.addEventListener('input', () => {
          set[name] = input.value;
          draw();
        });
        return knob(label, input);
      }),
    );
    draw();
  },
};

// Controls of the playgrounds, and code that changes with them -----------------------------------------------------------
function knob(label, control, tag = 'label') {
  const made = document.createElement(tag);
  made.className = 'knob';
  made.append(Object.assign(document.createElement('span'), { textContent: label }), control);
  return made;
}
function choice(label, options, now, change) {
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
function range(label, min, max, now, change) {
  const input = document.createElement('input');
  Object.assign(input, { type: 'range', min, max, value: now });
  input.addEventListener('input', () => change(Number(input.value)));
  return knob(label, input);
}
function check(label, now, change) {
  const input = Object.assign(document.createElement('input'), { type: 'checkbox', checked: now });
  input.addEventListener('change', () => change(input.checked));
  return knob(label, input);
}
const knobs = (figure, list) => figure.querySelector('.knobs').append(...list);
function codeFor(name) {
  const place = document.querySelector(`[data-code="${name}"] code`);
  return (text, language) => {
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
  };
}
// Each example starts when it comes near, so the page itself is there at once.
const waiting = new Set(document.querySelectorAll('[data-live]'));
function begin(figure) {
  if (!waiting.delete(figure)) return;
  near.unobserve(figure);
  void examples[figure.dataset.live](figure);
}
const near = new IntersectionObserver(
  (entries) => {
    for (const { isIntersecting, target } of entries) if (isIntersecting) begin(target);
  },
  { rootMargin: '700px' },
);
for (const figure of waiting) near.observe(figure);
/** Examples get their height when they start. Everything above a section has to have it, or a jump there misses. */
function beginAbove(section) {
  for (const figure of [...waiting])
    if (
      section.compareDocumentPosition(figure) &
      (Node.DOCUMENT_POSITION_PRECEDING | Node.DOCUMENT_POSITION_CONTAINED_BY)
    )
      begin(figure);
}

const buttons = document.querySelectorAll('button[data-look]');
function pick(next) {
  look = next;
  root.dataset.look = next;
  for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.look === next));
  for (const grid of grids) grid.setLook({ look: next });
}
for (const button of buttons) button.addEventListener('click', () => pick(button.dataset.look));
pick(look);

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

// The contents, and where you are in them.
const wide = matchMedia('(min-width: 1000px)');
const contents = document.querySelector('.contents details');
const fold = () => {
  contents.open = wide.matches;
};
wide.addEventListener('change', fold);
fold();
const links = new Map();
for (const section of document.querySelectorAll('main > section')) {
  const heading = section.querySelector('h2');
  if (!heading) continue;
  const link = Object.assign(document.createElement('a'), { href: `#${section.id}`, textContent: heading.textContent });
  const item = document.createElement('li');
  item.append(link);
  contents.querySelector('ol').append(item);
  links.set(section, link);
  const self = Object.assign(document.createElement('a'), {
    href: `#${section.id}`,
    className: 'self',
    textContent: '#',
  });
  self.setAttribute('aria-label', `Link to ${heading.textContent}`);
  heading.append(self);
  link.addEventListener('click', () => {
    beginAbove(section);
    if (!wide.matches) contents.open = false;
  });
}
const where = contents.querySelector('.where');
// On a phone it lies over the page, so a tap next to it or Escape puts it away.
addEventListener('pointerdown', ({ target }) => {
  if (!wide.matches && contents.open && !contents.contains(target)) contents.open = false;
});
addEventListener('keydown', ({ key }) => {
  if (key !== 'Escape' || wide.matches || !contents.open) return;
  contents.open = false;
  contents.querySelector('summary').focus();
});
contents.addEventListener('toggle', () => {
  if (contents.open && !wide.matches) contents.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
});
const seen = new Set();
const reading = new IntersectionObserver(
  (entries) => {
    for (const { isIntersecting, target } of entries) isIntersecting ? seen.add(target) : seen.delete(target);
    const first = [...links.keys()].find((section) => seen.has(section));
    where.textContent = links.get(first)?.textContent ?? 'On this page';
    for (const [section, link] of links)
      if (section === first) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
  },
  { rootMargin: '-160px 0px -45% 0px' },
);
for (const section of links.keys()) reading.observe(section);

// Opened with a link to one section: go there again now that everything above it has its height.
const asked = location.hash && document.querySelector(`main > ${CSS.escape(location.hash.slice(1)).replace(/^/, '#')}`);
if (asked) {
  beginAbove(asked);
  requestAnimationFrame(() => asked.scrollIntoView({ behavior: 'instant' }));
}
