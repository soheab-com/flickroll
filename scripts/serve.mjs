// Serves the demo, bundling it on request.
import { context } from 'esbuild';

const port = Number(process.env.PORT ?? 4173);
const ctx = await context({
  entryPoints: ['examples/demo.ts'],
  bundle: true,
  format: 'esm',
  outdir: '.',
  outbase: '.',
  splitting: true,
  chunkNames: 'examples/chunk-[hash]',
  write: false,
});
const { port: actual } = await ctx.serve({ servedir: '.', host: '127.0.0.1', port });
console.log(`Serving http://127.0.0.1:${actual}/examples/`);
