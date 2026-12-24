import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { expect, test } from 'vitest';
// @ts-expect-error the site is plain JavaScript
import { css, typescript } from '../site/builder/code.js';
// @ts-expect-error the site is plain JavaScript
import { decode, defaults, encode, groups } from '../site/builder/config.js';

type Config = Record<string, string | number | boolean>;
type Item = [key: string, label: string, type: string, list: [string, string][] | [number, number] | null];
const items = (groups as { items: Item[] }[]).flatMap((group) => group.items);

/** The defaults, everything on, everything off, each setting changed by itself, and a pile of mixtures. */
function configs(): Config[] {
  const other = ([key, , type, list]: Item, random: () => number): string | number | boolean => {
    if (type === 'check') return random() < 0.5;
    if (type === 'choice') return (list as [string, string][])[Math.floor(random() * list!.length)]![0];
    if (type === 'range')
      return (list as [number, number])[0] + Math.floor(random() * ((list as [number, number])[1] + 1));
    return key === 'title' ? "Sam's \\ photos" : '#12ab9f';
  };
  let seed = 7;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const all = (on: boolean) =>
    Object.fromEntries(
      Object.entries(defaults as Config).map(([key, value]) => [key, typeof value === 'boolean' ? on : value]),
    );
  return [
    defaults,
    all(true),
    all(false),
    ...items.map((item) => {
      const value = (defaults as Config)[item[0]];
      return { ...defaults, [item[0]]: typeof value === 'boolean' ? !value : other(item, random) };
    }),
    ...Array.from({ length: 40 }, () => Object.fromEntries(items.map((item) => [item[0], other(item, random)]))),
  ];
}

test('the code of the builder compiles, whatever was chosen', () => {
  const folder = 'scratch/generated';
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  configs().forEach((config, i) => {
    writeFileSync(`${folder}/${i}.ts`, typescript(config));
  });
  writeFileSync(`${folder}/css.d.ts`, "declare module '*.css';\n");
  writeFileSync(
    `${folder}/tsconfig.json`,
    JSON.stringify({
      compilerOptions: {
        strict: true,
        exactOptionalPropertyTypes: true,
        noUnusedLocals: true,
        noUnusedParameters: true,
        noEmit: true,
        skipLibCheck: true,
        target: 'es2024',
        lib: ['es2024', 'dom', 'dom.iterable'],
        module: 'esnext',
        moduleResolution: 'bundler',
        types: [],
        paths: { '@soheab-com/flickroll': ['../../src/index.ts'] },
      },
      include: ['*.ts'],
    }),
  );
  const { stdout } = spawnSync('npx', ['tsc', '-p', folder], { encoding: 'utf8' });
  expect(stdout).toBe('');
}, 60_000);

test('a link brings back what was chosen, and nothing else', () => {
  const chosen = { ...defaults, look: 'material', title: 'Été 2026', gap: 9, colors: true };
  expect(decode(encode(chosen))).toEqual(chosen);
  expect(encode(defaults)).toBe('');
  const bad = { look: '<img>', gap: 999, step: 1.5, accent: 'red;}', title: 'x'.repeat(200), dates: 'yes', nothing: 1 };
  const safe = decode(btoa(JSON.stringify(bad)));
  expect(safe).toEqual({ ...defaults, title: 'x'.repeat(40) });
  expect(decode('not a link')).toEqual(defaults);
  expect(css({ ...defaults, colors: true })).toContain('--flk-accent: #d6336c;');
});
