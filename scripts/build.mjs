// Builds dist/: one ES module, declarations from tsc, and the stylesheet.
import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { build } from 'esbuild';

rmSync('dist', { recursive: true, force: true });
await build({
  entryPoints: { index: 'src/index.ts', files: 'src/files/index.ts', locks: 'src/locks/index.ts' },
  bundle: true,
  splitting: true,
  chunkNames: 'shared-[hash]',
  external: ['pdfjs-dist'],
  format: 'esm',
  target: 'es2022',
  platform: 'neutral',
  sourcemap: true,
  outdir: 'dist',
});
await build({ entryPoints: ['src/flickroll.css', 'src/locks.css'], minify: true, outdir: 'dist' });
execFileSync('npx', ['tsc', '-p', 'tsconfig.build.json'], { stdio: 'inherit' });
