// The code to copy: everything that was chosen, and nothing that is already the default.

const quote = (text) => `'${text.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`;
const damping = (bounce) => Number((1 - bounce * 0.05).toFixed(2));

export function typescript(c) {
  const names = new Set(['mountGrid', 'openViewer', 'type Photo']);
  const out = [];
  const add = (...lines) => out.push(...lines);
  const glass = c.look === 'glass';
  const look = glass ? [] : ["look: 'material',"];
  const spring = c.bounce ? [`spring: { dampingRatio: ${damping(c.bounce)} },`] : [];
  const deletes = c.remove;
  const marks = c.favourite;

  add('// Your pictures. Every one needs a stable id, an address and its size.');
  add(
    'let photos: Photo[] = [',
    "  { id: 'boat', src: '/boat.jpg', thumb: '/boat-small.jpg', width: 3000, height: 2000, alt: 'A red boat at sea', date: new Date('2026-12-24') },",
    '];',
  );
  add("const host = document.querySelector<HTMLElement>('#photos')!;");
  if (marks)
    add(
      '',
      '// Keep these wherever you keep things.',
      'const loved = new Set<string>();',
      'function love(ids: string[]) {',
      '  const all = ids.every((id) => loved.has(id));',
      '  for (const id of ids) all ? loved.delete(id) : loved.add(id);',
      '  grid.redraw(ids);',
      '}',
    );
  if (deletes) {
    add('', 'function remove(ids: string[]) {', '  photos = photos.filter(({ id }) => !ids.includes(id));');
    if (c.header) add('  header.filters.setItems(photos);', '  grid.setItems(header.items);');
    else add('  grid.setItems(photos);');
    add('}');
  }
  if (!c.haptics) {
    names.add('setHaptics');
    add('', 'setHaptics(false);');
  }
  if (c.remember) {
    names.add('recallPlace').add('keepPlace');
    add('', "const place = recallPlace('library');");
  }
  if (c.header) {
    names.add('mountHeader');
    add('');
    if (c.filters) {
      names.add('type Filter');
      add('const filters: Filter<Photo>[] = [');
      if (marks) add("  { id: 'loved', label: 'Favourites', test: ({ id }) => loved.has(id) },");
      add(
        '  {',
        "    id: 'kind',",
        "    label: 'Type',",
        '    options: [',
        "      { id: 'picture', label: 'Pictures', test: (photo) => !photo.video && !photo.gif },",
        "      { id: 'video', label: 'Videos', test: (photo) => Boolean(photo.video) },",
        "      { id: 'gif', label: 'GIFs', test: (photo) => Boolean(photo.gif) },",
        '    ],',
        '  },',
        '];',
      );
    }
    add(
      'const header = mountHeader(host, {',
      `  title: ${quote(c.title || 'Library')},`,
      '  items: photos,',
      ...look.map((line) => `  ${line}`),
    );
    if (c.filters) add('  filters,');
    if (c.sorts)
      add(
        '  sorts: [',
        "    { id: 'new', label: 'Newest first', compare: (a, b) => Number(b.date) - Number(a.date) },",
        "    { id: 'old', label: 'Oldest first', compare: (a, b) => Number(a.date) - Number(b.date) },",
        '  ],',
      );
    if (c.edges !== 'blur') add(`  edges: '${c.edges}',`);
    if (c.remember)
      add('  ...(place?.filters && { state: place.filters }),', '  ...(place?.sort && { sort: place.sort }),');
    add('  onChange: (left) => grid.setItems(left),', '});');
    if (c.search && c.filters) {
      names.add('readQuery').add('matchesQuery');
      add(
        '',
        "const search = document.createElement('input');",
        "search.type = 'search';",
        "search.placeholder = 'Videos from last month';",
        'header.below.append(search);',
        "search.addEventListener('input', () => {",
        '  const query = readQuery(search.value, filters);',
        "  header.filters.narrow((photo) => matchesQuery(photo, query, { text: ({ alt }) => alt ?? '' }), query.state);",
        '});',
      );
    }
  }
  if (c.info)
    add(
      '',
      'function describe(photo: Photo) {',
      "  const details = document.createElement('div');",
      // biome-ignore lint/suspicious/noTemplateCurlyInString: it is code to copy
      '  details.textContent = `${photo.alt}, ${photo.width} × ${photo.height}`;',
      '  return details;',
      '}',
    );

  add('', 'function open(index: number) {', '  openViewer(grid, {', '    index,', ...look.map((line) => `    ${line}`));
  if (c.info) add('    info: describe,');
  if (c.info && c.infoOpen) add('    infoOpen: true,');
  for (const key of ['zoomToClose', 'pullToClose', 'swipeToClose', 'autoplay', 'filmstrip'])
    if (!c[key]) add(`    ${key}: false,`);
  if (c.maxZoom !== 4) add(`    maxZoom: ${c.maxZoom},`);
  if (c.float) add('    float: true,');
  add(...spring.map((line) => `    ${line}`));
  const actions = [];
  if (marks)
    actions.push(
      '      {',
      "        id: 'love',",
      "        label: 'Favourite',",
      '        icon: icons.heart,',
      "        key: 'f',",
      '        on: ({ id }) => loved.has(id),',
      '        run: ({ id }) => love([id]),',
      '      },',
    );
  if (c.float)
    actions.push(
      '      {',
      "        id: 'float',",
      "        label: 'Picture in picture',",
      '        icon: icons.play,',
      '        run: (_, viewer) => void viewer.float(),',
      '      },',
    );
  if (deletes) {
    actions.push(
      '      {',
      "        id: 'delete',",
      "        label: 'Delete',",
      '        icon: icons.bin,',
      "        place: 'end',",
      `        run: async ({ id }, viewer${c.ask ? ', button' : ''}) => {`,
    );
    if (c.ask)
      actions.push(
        `          const sure = await confirmFrom(button, { message: 'Delete this picture?', action: 'Delete', look: '${c.look}' });`,
        '          if (!sure) return;',
      );
    actions.push('          await viewer.remove(() => remove([id]));', '        },', '      },');
  }
  if (actions.length) {
    names.add('icons');
    add('    actions: [', ...actions, '    ],');
  }
  if (c.capture)
    add(
      '    onCapture: (frame) => {',
      "      const link = document.createElement('a');",
      '      link.href = URL.createObjectURL(frame);',
      "      link.download = 'frame.png';",
      '      link.click();',
      '    },',
    );
  if (c.remember) add('    onIndex: (_, { id }) => keeper.opened(id),', '    onClose: () => keeper.opened(null),');
  add('  });', '}');

  const normal = glass ? 2 : 4;
  add(
    '',
    'const grid = mountGrid(host, {',
    c.header ? '  items: header.items,' : '  items: photos,',
    ...look.map((line) => `  ${line}`),
  );
  if (c.shape !== 'square') add("  shape: 'whole',");
  if (c.step !== 1) add(`  step: ${c.step},`);
  if (c.remember) add('  ...(place && { step: place.step, shape: place.shape }),');
  if (c.gap !== normal) add(`  gap: ${c.gap},`);
  if (c.dates) add('  dates: true,');
  if (!c.pinch) add('  pinch: false,');
  else if (!c.zoomToOpen) add('  zoomToOpen: false,');
  if (c.selectable) add('  selectable: true,');
  add(...spring.map((line) => `  ${line}`));
  if (c.menu) {
    const asks = deletes && c.ask;
    if (marks || deletes) names.add('icons');
    add(`  menu: (chosen${asks ? ', tile' : ''}) => [`, '    {', '      many: false,', '      choices: [');
    if (marks)
      add(
        "        { label: 'Favourite', icon: icons.heart, closes: true, pick: () => love(chosen.map(({ id }) => id)) },",
      );
    if (deletes) {
      add(
        '        {',
        "          label: 'Delete',",
        '          icon: icons.bin,',
        '          danger: true,',
        '          closes: true,',
      );
      if (asks)
        add(
          '          pick: async () => {',
          "            const sure = await confirmFrom(tile, { message: 'Delete this?', action: 'Delete', look: '" +
            c.look +
            "', spot: 'beside' });",
          '            if (sure) remove(chosen.map(({ id }) => id));',
          '          },',
        );
      else add('          pick: () => remove(chosen.map(({ id }) => id)),');
      add('        },');
    }
    if (!marks && !deletes)
      add(
        "        { label: 'Copy link', closes: true, pick: () => navigator.clipboard.writeText(chosen.map(({ src }) => src).join('\\n')) },",
      );
    add('      ],', '    },', '  ],');
  }
  if (deletes && c.ask) names.add('confirmFrom');
  if (c.header) add('  onView: (seen) => header.view(seen),');
  add('  onOpen: open,', '});');
  if (c.remember) add(`const keeper = keepPlace({ name: 'library', grid${c.header ? ', header' : ''} }, place);`);
  if (c.back !== 'none') {
    names.add('mountBackGesture').add('snapshot');
    add(
      '',
      '// Call this just before you leave the page before this one.',
      'let previous: HTMLElement | null = null;',
      'export const leaving = (page: HTMLElement) => {',
      '  previous = snapshot(page);',
      '};',
      'mountBackGesture({',
      '  page: host,',
      `  style: '${c.back}',`,
      '  preview: () => previous,',
      '  onBack: () => history.back(),',
      '});',
    );
  }
  const list = [...names].sort((a, b) => a.replace('type ', '').localeCompare(b.replace('type ', '')));
  const one = `import { ${list.join(', ')} } from '@soheab-com/flickroll';`;
  const imports =
    one.length < 100 ? [one] : ['import {', ...list.map((name) => `  ${name},`), "} from '@soheab-com/flickroll';"];
  return [
    ...imports,
    "import '@soheab-com/flickroll/flickroll.css';",
    ...(c.colors ? ["import './photos.css';"] : []),
    '',
    ...out,
  ].join('\n');
}

export const html = (c) =>
  [
    '<!-- Lets the page reach under a phone’s status bar. -->',
    '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">',
    '',
    '<main id="photos"></main>',
    ...(c.back === 'none'
      ? []
      : ['<!-- For swiping back, #photos needs a background: the page before it shows behind. -->']),
  ].join('\n');

export function css(c) {
  const lines = ['/* photos.css */'];
  if (!c.colors && c.back === 'none')
    return [...lines, '/* Nothing is needed here. Turn on colours of your own to get some. */'].join('\n');
  if (c.colors)
    lines.push(
      ':root {',
      `  --flk-accent: ${c.accent};`,
      `  --flk-on-accent: ${onTop(c.accent)};`,
      `  --flk-surface: ${c.surface};`,
      `  --flk-ink: ${c.ink};`,
      `  --flk-raised: color-mix(in srgb, ${c.ink} 11%, ${c.surface});`,
      '}',
    );
  if (c.colors || c.back !== 'none')
    lines.push(`#photos { min-height: 100svh; background: ${c.colors ? 'var(--flk-surface)' : 'Canvas'}; }`);
  return lines.join('\n');
}
/** Black or white, whichever can be read on a colour. */
export function onTop(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.6 ? '#111111' : '#ffffff';
}
