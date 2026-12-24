// Colours code. It only finds where words, strings and comments are: nothing is ever run, and the result is a list of
// positions, not HTML, so a file can't put anything on the page but its own text.

export type Kind =
  | 'comment'
  | 'string'
  | 'number'
  | 'keyword'
  | 'constant'
  | 'type'
  | 'function'
  | 'key'
  | 'variable'
  | 'mark'
  | 'added'
  | 'removed';

/** From, to, and what it is. */
export type Token = readonly [from: number, to: number, kind: Kind];

interface Language {
  name: string;
  /** Tried in order at each position. Every pattern reads forward without ever going back over what it read. */
  rules: readonly (readonly [Kind | 'word', RegExp])[];
  /** What the words of a `word` rule are. */
  words?: Partial<Record<Kind, ReadonlySet<string>>>;
  anyCase?: boolean;
  /** Words before a `(` are functions, words with a capital are types. */
  shapes?: boolean;
}

const set = (words: string) => new Set(words.split(' '));
const DOUBLE = /"(?:\\[\s\S]|[^"\\\n])*"?/;
const SINGLE = /'(?:\\[\s\S]|[^'\\\n])*'?/;
const BLOCK = /\/\*[\s\S]*?(?:\*\/|$(?![\s\S]))/;
const SLASHES = /\/\/.*/;
const HASH = /#.*/;
const NUMBER =
  /\b(?:0[xX][\da-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+|\d[\d_]*(?:\.\d[\d_]*)?(?:[eE][+-]?\d+)?)[a-zA-Z%]*(?![\w])/;
const WORD = /[\p{L}_$][\p{L}\p{N}_$]*/u;
const LITERALS = set('true false null undefined NaN Infinity None True False nil nullptr self this super');

const script: Language = {
  name: 'JavaScript',
  rules: [
    ['comment', BLOCK],
    ['comment', SLASHES],
    ['string', DOUBLE],
    ['string', SINGLE],
    ['string', /`(?:\\[\s\S]|[^`\\])*`?/],
    [
      'string',
      /(?<=[=(,:[!&|?{};>]\s?|^\s{0,24}|\breturn )\/(?![/*])(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\n[])+\/[a-z]*/,
    ],
    ['mark', /@[\w.]+/],
    ['number', NUMBER],
    ['word', WORD],
  ],
  words: {
    keyword: set(
      'abstract as async await break case catch class const continue debugger declare default delete do else enum export extends finally for from function get if implements import in infer instanceof interface is keyof let namespace new of override private protected public readonly return satisfies set static switch throw try type typeof using var void while with yield',
    ),
    type: set('any bigint boolean never number object string symbol unknown'),
    constant: LITERALS,
  },
  shapes: true,
};

const general: Language = {
  name: 'Code',
  rules: [
    ['comment', BLOCK],
    ['comment', SLASHES],
    ['mark', /^\s{0,24}#\s?[a-z]+.*/],
    ['mark', /@[\w.]+|#!?\[[^\]\n]*\]/],
    ['string', /"""[\s\S]*?(?:"""|$(?![\s\S]))/],
    ['string', DOUBLE],
    ['string', /'(?:\\.[^'\n]{0,8}|[^'\\\n])'/],
    ['string', /`[^`]*`?/],
    ['number', NUMBER],
    ['word', WORD],
  ],
  words: {
    keyword: set(
      'abstract as async await base break case catch chan checked class const constexpr continue crate data default defer delegate delete do dyn else enum event explicit export extends extern fallthrough final finally fixed fn for foreach friend fun func function get go goto guard if impl implements import in inline inout instanceof interface internal is let lock loop macro match mod module move mut mutable namespace native new noexcept object of open operator out override package params private protected protocol pub public range readonly ref register return sealed select set signed sizeof static strictfp struct suspend switch synchronized template throw throws trait transient try type typedef typename union unsafe unsigned use using val var virtual void volatile when where while with yield',
    ),
    type: set(
      'bool boolean byte char double error float f32 f64 i8 i16 i32 i64 int isize long rune short str string u8 u16 u32 u64 uint usize String Vec Option Result',
    ),
    constant: LITERALS,
  },
  shapes: true,
};

const python: Language = {
  name: 'Python',
  rules: [
    ['comment', HASH],
    ['string', /\b[rRbBuUfFtT]{0,2}(?:"""[\s\S]*?(?:"""|$(?![\s\S]))|'''[\s\S]*?(?:'''|$(?![\s\S])))/],
    ['string', /"""[\s\S]*?(?:"""|$(?![\s\S]))|'''[\s\S]*?(?:'''|$(?![\s\S]))/],
    ['string', /(?:\b[rRbBuUfFtT]{1,2})?(?:"(?:\\[\s\S]|[^"\\\n])*"?|'(?:\\[\s\S]|[^'\\\n])*'?)/],
    ['mark', /^\s{0,40}@[\w.]+/],
    ['number', NUMBER],
    ['word', WORD],
  ],
  words: {
    keyword: set(
      'and as assert async await break case class continue def del elif else except finally for from global if import in is lambda match nonlocal not or pass raise return try type while with yield',
    ),
    type: set('bool bytes complex dict float frozenset int list object set str tuple'),
    constant: LITERALS,
  },
  shapes: true,
};

const sql: Language = {
  name: 'SQL',
  anyCase: true,
  rules: [
    ['comment', /--.*/],
    ['comment', BLOCK],
    ['string', /\$(\w{0,32})\$[\s\S]*?(?:\$\1\$|$(?![\s\S]))/],
    ['string', /'(?:''|[^'])*'?/],
    ['key', /"[^"\n]*"?|`[^`\n]*`?/],
    ['variable', /\$\d+|(?<!:):[a-z_]\w*|@\w+/i],
    ['number', NUMBER],
    ['word', WORD],
  ],
  words: {
    keyword: set(
      'add all alter analyze and any array as asc before begin between by cascade case cast check collate column commit concurrently conflict constraint create cross current database declare default deferrable delete desc distinct do domain drop each else end enum except exclude execute exists explain extension fetch filter first following for foreign from full function generated grant group having if ilike in index inherits inner insert instead intersect into is isnull join key language last lateral left like limit local lock loop materialized natural next no not nothing notnull nulls of offset on only or order outer over partition perform policy preceding primary procedure raise range recursive references refresh rename replace restrict return returning returns revoke right rollback row rows schema select sequence set setof similar some start table temp temporary then to transaction trigger truncate unbounded union unique unlogged update using vacuum values view when where while window with within',
    ),
    type: set(
      'bigint bigserial bit bool boolean bytea char character citext date decimal double float inet int integer interval json jsonb numeric precision real regclass serial smallint text time timestamp timestamptz tsvector uuid varchar varying vector zone',
    ),
    constant: set('true false null'),
  },
  shapes: true,
};

const DATE = /\b\d{4}-\d\d-\d\d(?:[T ]\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:?\d\d)?)?\b/;
const toml: Language = {
  name: 'TOML',
  rules: [
    ['comment', HASH],
    ['type', /^\s{0,40}\[\[?[^\]\n]*\]\]?/],
    ['key', /^\s{0,40}(?:[\w-]+|"[^"\n]*"|'[^'\n]*')(?:\s?\.\s?(?:[\w-]+|"[^"\n]*"|'[^'\n]*'))*(?=\s{0,40}=)/],
    ['key', /(?<=[{,]\s{0,4})[\w.-]+(?=\s{0,8}=)/],
    ['string', /"""[\s\S]*?(?:"""|$(?![\s\S]))|'''[\s\S]*?(?:'''|$(?![\s\S]))/],
    ['string', DOUBLE],
    ['string', /'[^'\n]*'?/],
    ['number', DATE],
    ['number', NUMBER],
    ['constant', /\b(?:true|false|inf|nan)\b/],
  ],
};
const yaml: Language = {
  name: 'YAML',
  rules: [
    ['comment', /(?<=^|\s)#.*/],
    ['mark', /^(?:---|\.\.\.)(?=\s|$)|^%.*/],
    [
      'key',
      /^\s{0,80}(?:- {1,8}){0,8}(?:"[^"\n]*"|'[^'\n]*'|[^\s#:"'[\]{},&*!|>%@`-][^\n:#]*|-?[\w./$-]+)(?=:(?:\s|$))/,
    ],
    ['key', /(?<=[{,]\s{0,4})[\w.$-]+(?=:\s)/],
    ['string', /"(?:\\[\s\S]|[^"\\])*"?/],
    ['string', /(?<=[\s[{,]|^)'(?:''|[^'])*'?/],
    ['variable', /(?<=\s|^)[&*][\w-]+/],
    ['type', /(?<=\s|^)!{1,2}[\w/.-]*/],
    ['variable', /\$\{\{?[^}\n]*\}?\}/],
    ['number', DATE],
    ['number', /(?<=[\s[,:]|^)[-+]?\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?(?=\s|$|[,\]}])/],
    ['constant', /(?<=[\s[,:]|^)(?:true|false|null|yes|no|on|off|~)(?=\s|$|[,\]}])/i],
  ],
};
const json: Language = {
  name: 'JSON',
  rules: [
    ['key', /"(?:\\.|[^"\\\n])*"(?=\s{0,8}:)/],
    ['string', DOUBLE],
    ['comment', BLOCK],
    ['comment', SLASHES],
    ['number', /-?\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b/],
    ['constant', /\b(?:true|false|null)\b/],
  ],
};
const ini: Language = {
  name: 'Settings',
  rules: [
    ['comment', /^\s{0,40}[#;].*/],
    ['type', /^\s{0,40}\[[^\]\n]*\]/],
    ['keyword', /^\s{0,8}export(?=\s)/],
    ['key', /^\s{0,40}[\w.-]+(?=\s{0,40}[=:])/],
    ['string', DOUBLE],
    ['string', SINGLE],
    ['variable', /\$\{[^}\n]*\}|\$\w+|%\w+%?/],
    ['constant', /\b(?:true|false|yes|no|on|off)\b/i],
    ['number', NUMBER],
  ],
};
const shell: Language = {
  name: 'Shell',
  rules: [
    ['comment', /(?<=^|\s)#.*/],
    ['variable', /\$\{[^}\n]*\}|\$[\w@#?*!$-]/],
    ['string', /"(?:\\[\s\S]|[^"\\])*"?/],
    ['string', /'[^']*'?/],
    ['key', /\b\w+(?==)/],
    ['variable', /(?<=\s)--?[\w-]+/],
    ['number', NUMBER],
    ['word', WORD],
  ],
  words: {
    keyword: set(
      'if then else elif fi for while until do done case esac in function return local export readonly declare set unset shift exit trap source select time',
    ),
    function: set(
      'awk cat cd chmod chown cp curl cut date docker echo find git grep head kill ln ls make mkdir mv node npm printf python pwd read rm sed sleep sort ssh sudo systemctl tail tar tee test touch tr uniq uv wc wget xargs',
    ),
    constant: set('true false'),
  },
};
const markup: Language = {
  name: 'HTML',
  rules: [
    ['comment', /<!--[\s\S]*?(?:-->|$(?![\s\S]))/],
    ['mark', /<!\[CDATA\[[\s\S]*?(?:\]\]>|$(?![\s\S]))|<[!?][^>]*>?/],
    ['keyword', /<\/?[\w:.-]+|\/?>/],
    ['key', /(?<=\s)[@:\w.-]+(?=\s?=\s?["'])/],
    ['string', /(?<==\s?)(?:"[^"]*"?|'[^']*'?)/],
    ['constant', /&(?:#\w+|\w+);/],
  ],
};
const css: Language = {
  name: 'CSS',
  rules: [
    ['comment', BLOCK],
    ['string', DOUBLE],
    ['string', SINGLE],
    ['keyword', /@[\w-]+|!important/],
    ['variable', /--[\w-]+/],
    ['number', /#[\da-fA-F]{3,8}\b/],
    ['key', /(?<=[{;]\s{0,80}|^\s{0,80})[\w-]+(?=\s?:)/],
    ['function', /[\w-]+(?=\()/],
    ['type', /[.#][A-Za-z_-][\w-]*/],
    ['number', /-?(?:\d*\.)?\d+(?:%|[a-z]{1,5})?\b/i],
    ['word', /[\w-]+/],
  ],
};
const markdown: Language = {
  name: 'Markdown',
  rules: [
    ['string', /^(`{3,}|~{3,})[\s\S]*?(?:^\1|$(?![\s\S]))/],
    ['keyword', /^#{1,6} .*/],
    ['string', /`[^`\n]+`/],
    ['comment', /^\s{0,3}>.*|<!--[\s\S]*?(?:-->|$(?![\s\S]))/],
    ['mark', /^\s{0,20}(?:[-*+]|\d+[.)])(?= )/],
    ['type', /\*\*[^*\n]+\*\*|__[^_\n]+__/],
    ['function', /!?\[[^\][\n]{0,400}\]\([^)\n]{0,2000}\)|https?:\/\/[^\s)>]+/],
  ],
};
const diff: Language = {
  name: 'Diff',
  rules: [
    ['mark', /^(?:diff|index|\+\+\+|---|new file|deleted file|similarity|rename).*/],
    ['keyword', /^@@.*/],
    ['added', /^\+.*/],
    ['removed', /^-.*/],
  ],
};
const log: Language = {
  name: 'Log',
  rules: [
    ['comment', /\b\d{4}-\d\d-\d\d[T ]\d\d:\d\d:\d\d[^\s\]]*|\b\d\d:\d\d:\d\d(?:[.,]\d+)?\b/],
    ['removed', /\b(?:error|err|fatal|critical|crit|panic|exception|failed|failure|traceback)\b/i],
    ['mark', /\b(?:warning|warn|notice)\b/i],
    ['added', /\b(?:info|ok|success|succeeded|started|ready)\b/i],
    ['keyword', /\b(?:debug|trace|GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/],
    ['string', /"[^"\n]*"/],
    ['function', /https?:\/\/[^\s"')\]]+/],
    ['number', /\b\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?\b/],
    ['number', NUMBER],
  ],
};
const plainText: Language = { name: 'Text', rules: [] };

const named = (language: Language, name: string): Language => ({ ...language, name });
const table = (name: string) => named(plainText, name);
const languages: Record<string, Language> = {
  js: script,
  mjs: script,
  cjs: script,
  jsx: script,
  ts: named(script, 'TypeScript'),
  tsx: named(script, 'TypeScript'),
  mts: named(script, 'TypeScript'),
  cts: named(script, 'TypeScript'),
  py: python,
  pyi: python,
  pyw: python,
  sql,
  psql: sql,
  ddl: sql,
  toml,
  lock: toml,
  yaml,
  yml: yaml,
  json,
  jsonc: json,
  json5: json,
  jsonl: json,
  ndjson: json,
  webmanifest: json,
  map: json,
  ini,
  cfg: ini,
  conf: ini,
  env: ini,
  properties: ini,
  service: ini,
  timer: ini,
  editorconfig: ini,
  sh: shell,
  bash: shell,
  zsh: shell,
  fish: shell,
  dockerfile: named(shell, 'Dockerfile'),
  makefile: named(shell, 'Makefile'),
  html: markup,
  htm: markup,
  xhtml: markup,
  xml: named(markup, 'XML'),
  svg: named(markup, 'SVG'),
  vue: named(markup, 'Vue'),
  svelte: named(markup, 'Svelte'),
  jinja2: named(markup, 'Jinja'),
  rss: named(markup, 'XML'),
  plist: named(markup, 'XML'),
  css,
  scss: named(css, 'SCSS'),
  less: named(css, 'Less'),
  md: markdown,
  markdown,
  diff,
  patch: diff,
  log,
  csv: table('CSV'),
  tsv: table('TSV'),
  txt: plainText,
  text: plainText,
  go: named(general, 'Go'),
  rs: named(general, 'Rust'),
  java: named(general, 'Java'),
  kt: named(general, 'Kotlin'),
  swift: named(general, 'Swift'),
  c: named(general, 'C'),
  h: named(general, 'C'),
  cpp: named(general, 'C++'),
  hpp: named(general, 'C++'),
  cs: named(general, 'C#'),
  php: named(general, 'PHP'),
  dart: named(general, 'Dart'),
  scala: named(general, 'Scala'),
  zig: named(general, 'Zig'),
  graphql: named(general, 'GraphQL'),
  proto: named(general, 'Protobuf'),
};

/** The kinds of files that can be read, by the end of their name. */
export const readable = Object.keys(languages);

/** Which language a file is in, from its name and first line. */
export function languageOf(filename: string, start = ''): string {
  const name = filename.toLowerCase().split('/').pop() ?? '';
  if (/^\.?env(\.|$)/.test(name)) return 'env';
  const whole = name.replace(/^\./, '');
  if (Object.hasOwn(languages, whole)) return whole;
  if (/^dockerfile/.test(name)) return 'dockerfile';
  const extension = name.includes('.') ? name.split('.').pop()! : '';
  if (extension && extension !== 'txt' && Object.hasOwn(languages, extension)) return extension;
  const shebang = /^#!.*\b(python|node|deno|bun|bash|zsh|sh)/.exec(start)?.[1];
  if (shebang) return shebang === 'python' ? 'py' : /sh$/.test(shebang) ? 'sh' : 'js';
  return 'txt';
}
export const languageName = (id: string) => (languages[id] ?? plainText).name;

/** Find the coloured parts of a text, from start to end, a few at a time. */
export function* tokens(text: string, id: string): Generator<Token> {
  const language = languages[id] ?? plainText;
  if (!language.rules.length) return;
  // Each rule becomes one group. Groups inside rules would shift the count, so those are counted too.
  const kinds: (Kind | 'word' | null)[] = [];
  const source = language.rules
    .map(([kind, rule]) => {
      const inner = new RegExp(`${rule.source}|`, rule.flags).exec('')!.length - 1;
      const offset = kinds.length + 1;
      kinds.push(kind, ...Array.from({ length: inner }, () => null));
      return `(${rule.source.replace(/\\([1-9])/g, (_, n) => `\\${Number(n) + offset}`)})`;
    })
    .join('|');
  const pattern = new RegExp(
    source,
    `gmu${language.anyCase || language.rules.some(([, rule]) => rule.ignoreCase) ? 'i' : ''}`,
  );
  for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
    const [found] = match;
    if (!found) {
      pattern.lastIndex++;
      continue;
    }
    const rule = kinds.findIndex((kind, i) => kind !== null && match[i + 1] !== undefined);
    let kind = kinds[rule]!;
    const end = match.index + found.length;
    if (kind === 'word') {
      const word = language.anyCase ? found.toLowerCase() : found;
      const known = (Object.keys(language.words ?? {}) as Kind[]).find((name) => language.words![name]!.has(word));
      if (known) kind = known;
      else if (language.shapes && text[end] === '(') kind = 'function';
      else if (language.shapes && !language.anyCase && /^\p{Lu}/u.test(found)) kind = 'type';
      else continue;
    }
    yield [match.index, end, kind as Kind];
  }
}

/** Lay JSON out over lines. The text of every value stays exactly as it was, so big numbers keep all their digits. */
export function layoutJson(text: string): string | null {
  try {
    JSON.parse(text);
  } catch {
    return null;
  }
  let out = '';
  let depth = 0;
  const line = () => `\n${'  '.repeat(depth)}`;
  const parts = text.match(/"(?:\\.|[^"\\])*"|[{}[\],:]|[^\s{}[\],:"]+/g) ?? [];
  parts.forEach((part, i) => {
    if (part === '{' || part === '[') {
      const empty = parts[i + 1] === '}' || parts[i + 1] === ']';
      depth++;
      out += part + (empty ? '' : line());
    } else if (part === '}' || part === ']') {
      depth--;
      out += (parts[i - 1] === '{' || parts[i - 1] === '[' ? '' : line()) + part;
    } else if (part === ',') out += part + line();
    else out += part === ':' ? ': ' : part;
  });
  return out;
}

/** Read comma or tab separated values, with quotes. */
export function readTable(text: string, separator: string, most = 2000): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length && rows.length < most; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') cell += text[++i];
      else quoted = false;
    } else if (c === '"' && !cell) quoted = true;
    else if (c === separator) {
      row.push(cell);
      cell = '';
    } else if (c === '\n') {
      row.push(cell.replace(/\r$/, ''));
      rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if ((cell || row.length) && rows.length < most) rows.push([...row, cell]);
  return rows;
}

/** Bytes to text: UTF-8, UTF-16 with a mark, or else the old Windows encoding. Null when it isn't text at all. */
export function decode(bytes: Uint8Array): { text: string; encoding: string } | null {
  const [a, b] = bytes;
  if (a === 0xff && b === 0xfe) return { text: new TextDecoder('utf-16le').decode(bytes), encoding: 'UTF-16' };
  if (a === 0xfe && b === 0xff) return { text: new TextDecoder('utf-16be').decode(bytes), encoding: 'UTF-16' };
  if (bytes.subarray(0, 8192).includes(0)) return null;
  try {
    // A file that was cut off may end in the middle of a letter.
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes, { stream: true }), encoding: 'UTF-8' };
  } catch {
    return { text: new TextDecoder('windows-1252').decode(bytes), encoding: 'Windows-1252' };
  }
}
