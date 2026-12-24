import { describe, expect, it } from 'vitest';
import { decode, type Kind, languageOf, layoutJson, readable, readTable, tokens } from '../src/files/highlight.js';

const parts = (language: string, text: string) =>
  [...tokens(text, language)].map(([from, to, kind]) => [text.slice(from, to).trim(), kind]);
const has = (language: string, text: string, ...expected: [string, Kind][]) => {
  const found = parts(language, text);
  for (const part of expected) expect(found, `${part[0]} in ${text}`).toContainEqual(part);
};

describe('colours', () => {
  it('Python', () => {
    has(
      'py',
      'class Cat(Base):\n    @property\n    def meow(self, n: int = 3) -> str:\n        """Say # it."""\n        return f"m{n}" # done',
      ['class', 'keyword'],
      ['Base', 'type'],
      ['@property', 'mark'],
      ['meow', 'function'],
      ['int', 'type'],
      ['3', 'number'],
      ['"""Say # it."""', 'string'],
      ['f"m{n}"', 'string'],
      ['# done', 'comment'],
    );
  });
  // biome-ignore-start lint/suspicious/noTemplateCurlyInString: it's the code being read
  it('JavaScript', () => {
    has(
      'ts',
      'const re = /a\\/[/]b/gi; // no\nexport async function go() { return `x${1}` + null / 2 / 3 }',
      ['const', 'keyword'],
      ['/a\\/[/]b/gi', 'string'],
      ['// no', 'comment'],
      ['go', 'function'],
      ['`x${1}`', 'string'],
      ['null', 'constant'],
      ['2', 'number'],
    );
  });
  // biome-ignore-end lint/suspicious/noTemplateCurlyInString: it's the code being read
  it('SQL, in any case, with dollar quotes', () => {
    has(
      'sql',
      "Select count(*) FROM t WHERE a = 'it''s' AND b = $1 -- x\nDO $fn$ BEGIN; END $fn$;",
      ['Select', 'keyword'],
      ['count', 'function'],
      ["'it''s'", 'string'],
      ['$1', 'variable'],
      ['-- x', 'comment'],
      ['$fn$ BEGIN; END $fn$', 'string'],
    );
  });
  it('TOML', () => {
    has(
      'toml',
      '[tool.ruff] # x\nline-length = 100\nwhen = 2026-12-24\non = true\na = { b = "c#d" }',
      ['[tool.ruff]', 'type'],
      ['# x', 'comment'],
      ['line-length', 'key'],
      ['100', 'number'],
      ['2026-12-24', 'number'],
      ['true', 'constant'],
      ['b', 'key'],
      ['"c#d"', 'string'],
    );
  });
  it('YAML', () => {
    has(
      'yaml',
      '# top\nname: Build # it\non:\n  - push: true\nurl: http://a.b/#c\nref: *base',
      ['# top', 'comment'],
      ['name', 'key'],
      ['# it', 'comment'],
      ['- push', 'key'],
      ['true', 'constant'],
      ['*base', 'variable'],
    );
    expect(parts('yaml', 'url: http://a.b/#c')).toEqual([['url', 'key']]);
  });
  it('JSON tells keys from values', () => {
    expect(parts('json', '{"a": "b", "n": -1.5e3, "t": null}')).toEqual([
      ['"a"', 'key'],
      ['"b"', 'string'],
      ['"n"', 'key'],
      ['-1.5e3', 'number'],
      ['"t"', 'key'],
      ['null', 'constant'],
    ]);
  });
});

it('covers every language in order, without overlaps, and quickly on hostile input', () => {
  const nasty = [
    '"'.repeat(40_000),
    '/*'.repeat(30_000),
    ' '.repeat(60_000),
    `${'a.'.repeat(30_000)}=`,
    '<'.repeat(40_000),
    `${'['.repeat(40_000)}`,
    '- '.repeat(30_000),
    '`'.repeat(40_001),
    '$a$'.repeat(20_000),
    `${'\\'.repeat(40_001)}`,
    '1'.repeat(40_000),
    'a'.repeat(60_000),
    '{ '.repeat(30_000),
  ];
  for (const language of readable)
    for (const text of nasty) {
      const begin = performance.now();
      let last = 0;
      for (const [from, to] of tokens(text, language)) {
        expect(from >= last && to > from).toBe(true);
        last = to;
      }
      expect(performance.now() - begin, `${language}: ${text.slice(0, 6)}`).toBeLessThan(1500);
    }
}, 120_000);

it('recognises files by name and first line', () => {
  expect(
    ['a.PY', 'Dockerfile', '.env.local', 'x.tar.toml', '.editorconfig', 'README'].map((name) => languageOf(name)),
  ).toEqual(['py', 'dockerfile', 'env', 'toml', 'editorconfig', 'txt']);
  expect(languageOf('run', '#!/usr/bin/env python3')).toBe('py');
});
it('lays out JSON without touching the values', () => {
  expect(layoutJson('{"id":12345678901234567890,"a":[1,{}],"s":"x: {,}"}')).toBe(
    '{\n  "id": 12345678901234567890,\n  "a": [\n    1,\n    {}\n  ],\n  "s": "x: {,}"\n}',
  );
  expect(layoutJson('{nope')).toBeNull();
});
it('reads tables with quotes', () => {
  expect(readTable('a,b\r\n"x, y","say ""hi"""\nlast,', ',')).toEqual([
    ['a', 'b'],
    ['x, y', 'say "hi"'],
    ['last', ''],
  ]);
});
it('decodes text and refuses what is not', () => {
  expect(decode(new TextEncoder().encode('één'))).toEqual({ text: 'één', encoding: 'UTF-8' });
  expect(decode(new Uint8Array([0xe9, 0x74]))?.text).toBe('ét');
  expect(decode(new Uint8Array([0xff, 0xfe, 0x41, 0]))?.text).toBe('A');
  expect(decode(new Uint8Array([0x89, 0x50, 0, 0, 1]))).toBeNull();
});
