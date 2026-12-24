// Builds everything on soheab.com/flickroll: the start page, the demo and the docs, as plain files that work at any
// address. The server serves site/dist as it is, so building there puts it live. Give another folder to try it first:
// `node scripts/site.mjs scratch/site`.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';

const out = process.argv[2] ?? 'site/dist';
rmSync(out, { recursive: true, force: true });
const shared = {
  bundle: true,
  splitting: true,
  chunkNames: 'chunk-[hash]',
  format: 'esm',
  target: ['es2022', 'safari17.4'],
  external: ['fonts/*', 'photos/*'],
  minify: true,
  metafile: true,
  outdir: out,
};
const [apps, first] = await Promise.all([
  build({
    ...shared,
    entryPoints: { demo: 'demo/app.js', docs: 'site/docs/docs.js', builder: 'site/builder/builder.js' },
  }),
  // On its own, so it only has the few things from Flickroll it uses.
  build({ ...shared, entryPoints: { start: 'site/start.js' } }),
  build({
    ...shared,
    splitting: false,
    entryPoints: {
      start: 'site/style.css',
      demo: 'demo/style.css',
      docs: 'site/docs/docs.css',
      builder: 'site/builder/builder.css',
    },
  }),
]);
const outputs = { ...apps.metafile.outputs, ...first.metafile.outputs };
for (const name of ['photos', 'fonts', 'files']) cpSync(`demo/${name}`, `${out}/${name}`, { recursive: true });
for (const name of ['icon.svg', 'icon-180.png', 'social.jpg']) cpSync(`site/${name}`, `${out}/${name}`);
cpSync('node_modules/pdfjs-dist/build/pdf.worker.min.mjs', `${out}/pdf.worker.js`);

/** The scripts a page needs right away, so the browser gets them all at once instead of one after the other. */
function preloads(entry, up) {
  const seen = new Set();
  const walk = (file) => {
    for (const { path, kind } of outputs[file]?.imports ?? [])
      if (kind === 'import-statement' && !seen.has(path)) {
        seen.add(path);
        walk(path);
      }
  };
  walk(`${out}/${entry}`);
  return [...seen].map((path) => `<link rel="modulepreload" href="${up}${path.slice(out.length + 1)}">`).join('\n');
}
function page(from, to, entry, up, fill = (html) => html) {
  const html = fill(readFileSync(from, 'utf8')).replace('</head>', () => `${preloads(entry, up)}\n</head>`);
  mkdirSync(`${out}/${to}`, { recursive: true });
  writeFileSync(`${out}/${to}index.html`, html);
}

// Docs: tables come from the types themselves, and the code is coloured here instead of in the browser. --------------
await build({ entryPoints: ['src/files/highlight.ts'], bundle: true, format: 'esm', outfile: 'scratch/highlight.mjs' });
const { tokens } = await import('../scratch/highlight.mjs');
const esc = (text) => text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const prose = (text) => esc(text).replace(/`([^`]+)`/g, '<code>$1</code>');
function color(text, language) {
  let html = '';
  let last = 0;
  for (const [from, to, kind] of tokens(text, language)) {
    html += `${esc(text.slice(last, from))}<i class="c-${kind}">${esc(text.slice(from, to))}</i>`;
    last = to;
  }
  return html + esc(text.slice(last));
}
const unindent = (text) => {
  const lines = text.replace(/^\n+|\s+$/g, '').split('\n');
  const by = Math.min(...lines.filter((line) => line.trim()).map((line) => line.search(/\S/)));
  return lines.map((line) => line.slice(by)).join('\n');
};
const plain = (html) =>
  html.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&amp;', '&');

/** The members of an exported interface, with the comments above them. */
export function members(source, name) {
  const start = source.search(new RegExp(`^export interface ${name}\\b`, 'm'));
  if (start < 0) throw new Error(`There is no interface ${name}`);
  const body = source.slice(source.indexOf('{\n', start) + 2, source.indexOf('\n}', start));
  const found = [];
  let about = '';
  let member = '';
  let inside = false;
  for (const line of body.split('\n')) {
    const text = line.trim();
    if (!member && (text.startsWith('/**') || inside)) {
      about += ` ${text.replace(/^\/\*\*\s?|^\*\s?|\s*\*\/$/g, '')}`;
      inside = !text.endsWith('*/');
      continue;
    }
    if (!text) continue;
    member += `${member && ' '}${text}`;
    const depth = (member.match(/[{(]/g) ?? []).length - (member.match(/[)}]/g) ?? []).length;
    if (depth || !text.endsWith(';')) continue;
    const [, key, optional, type] = member.match(/^(?:readonly )?(\w+)(\??)(.*);$/);
    const clean = type.replace(/^:\s*/, '').replace(/;? \}/g, ' }');
    found.push({ key, optional: Boolean(optional), type: clean, about: about.trim() });
    about = member = '';
  }
  return found;
}
/** What you get back, instead of what you pass in. */
const given = new Set(['Grid', 'Viewer', 'Query']);
function api(file, name) {
  const rows = members(readFileSync(`src/${file}.ts`, 'utf8'), name).map(({ key, optional, type, about }) => {
    const code = type.startsWith('(') && !type.startsWith('((') && !/=>/.test(type) ? `${key}${type}` : type;
    return `<div class="member"><dt><code>${key}</code>${optional || given.has(name) ? '' : '<span class="must">needed</span>'}</dt><dd><code class="type">${color(code, 'ts')}</code>${about ? `<p>${prose(about)}</p>` : ''}</dd></div>`;
  });
  return `<details class="api"><summary><code>${name}</code><span>${rows.length} ${rows.length === 1 ? 'property' : 'properties'}</span></summary><dl>${rows.join('')}</dl></details>`;
}

page('site/index.html', '', 'start.js', '');
page('demo/index.html', 'demo/', 'demo.js', '../');
page('site/builder/index.html', 'builder/', 'builder.js', '../');
page('site/docs/index.html', 'docs/', 'docs.js', '../', (html) =>
  html
    .replace(/\{\{api (\S+) (\S+)\}\}/g, (_, file, name) => api(file, name))
    .replace(/<pre data-lang="(\w+)">([\s\S]*?)<\/pre>/g, (_, language, text) => {
      const code = unindent(plain(text));
      return `<div class="code"><pre tabindex="0"><code>${color(code, language)}</code></pre><button type="button" class="copy">Copy</button></div>`;
    }),
);
