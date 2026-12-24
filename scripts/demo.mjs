// Builds the public demo: a folder of plain files that works at any address. soheab.com serves demo/dist as it is, so
// building there puts it live. Give another folder to try it first: `node scripts/demo.mjs scratch/demo`.
import { cpSync, rmSync } from 'node:fs';
import { build } from 'esbuild';

const out = process.argv[2] ?? 'demo/dist';
rmSync(out, { recursive: true, force: true });
await build({
  entryPoints: ['demo/app.js', 'demo/style.css'],
  bundle: true,
  splitting: true,
  chunkNames: 'chunk-[hash]',
  format: 'esm',
  target: ['es2022', 'safari17.4'],
  external: ['fonts/*', 'photos/*'],
  minify: true,
  outdir: out,
});
for (const name of ['index.html', 'photos', 'fonts', 'files', 'icon.svg', 'icon-180.png', 'social.jpg'])
  cpSync(`demo/${name}`, `${out}/${name}`, { recursive: true });
cpSync('node_modules/pdfjs-dist/build/pdf.worker.min.mjs', `${out}/pdf.worker.js`);
