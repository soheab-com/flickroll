// Builds the public demo into demo/dist: a folder of plain files that works at any address.
import { cpSync, rmSync } from 'node:fs';
import { build } from 'esbuild';

const out = 'demo/dist';
rmSync(out, { recursive: true, force: true });
await build({
  entryPoints: { demo: 'demo/main.ts' },
  bundle: true,
  splitting: true,
  chunkNames: 'chunk-[hash]',
  format: 'esm',
  target: 'es2022',
  minify: true,
  outdir: out,
});
await build({ entryPoints: ['src/flickroll.css'], minify: true, outdir: out });
for (const name of [
  'index.html',
  'look.js',
  'demo.css',
  'photos',
  'fonts',
  'files',
  'icon.svg',
  'icon-180.png',
  'social.jpg',
])
  cpSync(`demo/${name}`, `${out}/${name}`, { recursive: true });
cpSync('node_modules/pdfjs-dist/build/pdf.worker.min.mjs', `${out}/pdf.worker.js`);
