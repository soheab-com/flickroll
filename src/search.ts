// Turns a sentence into filters: "videos from last month over 5 mb" becomes three of them, and whatever is left are
// words to look for. Pure, so it runs the same in a browser and on a server.

import type { Filter, FilterState } from './filters.js';
import type { Photo } from './types.js';

export interface DateRange {
  label: string;
  /** From this moment… */
  from: Date;
  /** …up to but not including this one. */
  to: Date;
}
export interface SizeLimit {
  label: string;
  least?: number;
  most?: number;
}
export interface Query {
  /** Filters that were recognised. */
  state: FilterState;
  date: DateRange | null;
  /** In bytes. */
  size: SizeLimit | null;
  /** In seconds. */
  length: SizeLimit | null;
  /** What wasn't understood: words to look for in names and pictures. */
  words: string[];
}

const MONTHS = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
];
const SEASONS: Record<string, number> = { spring: 2, summer: 5, autumn: 8, fall: 8, winter: 11 };
const FILLER = new Set(
  'a an the of in on at from with and or my me i all show find get that this these is are was were by to for some any pictures picture photos photo images image files file taken made uploaded where which'.split(
    ' ',
  ),
);
const day = (year: number, month: number, date = 1) => new Date(year, month, date);
const title = (text: string) => text[0]!.toUpperCase() + text.slice(1);

/** Lowercase, without accents, single spaces. */
export const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}.<>]+/gu, ' ')
    .trim();

type Reader = [RegExp, (match: RegExpExecArray, now: Date) => DateRange | null];
const month = (word: string) =>
  MONTHS.findIndex((name) => name === word || (word.length === 3 && name.startsWith(word)));
const names = MONTHS.flatMap((name) => [name, name.slice(0, 3)]).join('|');
const readers: Reader[] = [
  [
    /\b(today|yesterday)\b/,
    ([, word], now) => {
      const from = day(now.getFullYear(), now.getMonth(), now.getDate() - (word === 'today' ? 0 : 1));
      return { label: title(word!), from, to: day(from.getFullYear(), from.getMonth(), from.getDate() + 1) };
    },
  ],
  [
    /\b(?:the )?(?:last|past) (\d+)? ?(day|week|month|year)s?\b/,
    ([, count, unit], now) => {
      const n = Number(count ?? 1);
      const [y, m, d] = [now.getFullYear(), now.getMonth(), now.getDate()];
      if (!count && unit === 'month') return { label: 'Last month', from: day(y, m - 1), to: day(y, m) };
      if (!count && unit === 'year') return { label: 'Last year', from: day(y - 1, 0), to: day(y, 0) };
      const from =
        unit === 'day'
          ? day(y, m, d - n + 1)
          : unit === 'week'
            ? day(y, m, d - n * 7)
            : unit === 'month'
              ? day(y, m - n, d)
              : day(y - n, m, d);
      return { label: `Last ${count ? `${n} ` : ''}${unit}${n > 1 ? 's' : ''}`, from, to: day(y, m, d + 1) };
    },
  ],
  [
    /\bthis (week|month|year)\b/,
    ([, unit], now) => {
      const [y, m, d] = [now.getFullYear(), now.getMonth(), now.getDate()];
      if (unit === 'week') {
        const monday = d - ((now.getDay() + 6) % 7);
        return { label: 'This week', from: day(y, m, monday), to: day(y, m, monday + 7) };
      }
      return unit === 'month'
        ? { label: 'This month', from: day(y, m), to: day(y, m + 1) }
        : { label: 'This year', from: day(y, 0), to: day(y + 1, 0) };
    },
  ],
  [
    new RegExp(`\\b(${names})(?: ((?:19|20)\\d\\d))?\\b`),
    ([, word, year], now) => {
      const m = month(word!);
      // Without a year it's the most recent one there has been.
      const y = year ? Number(year) : now.getFullYear() - (m > now.getMonth() ? 1 : 0);
      return { label: `${title(MONTHS[m]!)} ${y}`, from: day(y, m), to: day(y, m + 1) };
    },
  ],
  [
    /\b(spring|summer|autumn|fall|winter) ((?:19|20)\d\d)\b|\b(?:last|this) (spring|summer|autumn|fall|winter)\b/,
    ([, a, year, b], now) => {
      const name = (a ?? b)!;
      const m = SEASONS[name]!;
      const y = year ? Number(year) : now.getFullYear() - (day(now.getFullYear(), m) > now ? 1 : 0);
      return { label: `${title(name)} ${y}`, from: day(y, m), to: day(y, m + 3) };
    },
  ],
  [/\b((?:19|20)\d\d)\b/, ([, year]) => ({ label: year!, from: day(Number(year), 0), to: day(Number(year) + 1, 0) })],
];

const MORE = '(?:over|above|(?:larger|bigger|longer|more) than|at least|>)';
const LESS = '(?:under|below|(?:smaller|shorter|less) than|at most|<)';
function limit(text: string, units: Record<string, number>): [SizeLimit | null, string] {
  const match = new RegExp(`(?:(${MORE})|(${LESS})) ?(\\d+(?:\\.\\d+)?) ?(${Object.keys(units).join('|')})\\b`).exec(
    text,
  );
  if (!match) return [null, text];
  const value = Number(match[3]) * units[match[4]!]!;
  const amount = `${match[3]} ${match[4]!.length < 3 && match[4] !== 's' ? match[4]!.toUpperCase() : match[4]}`;
  const found = match[1] ? { label: `Over ${amount}`, least: value } : { label: `Under ${amount}`, most: value };
  return [found, text.replace(match[0], ' ')];
}

/** Understand a search. `filters` are matched by their labels and `words`, in singular and plural. */
export function readQuery<T extends Photo>(text: string, filters: readonly Filter<T>[], now = new Date()): Query {
  const [size, unsized] = limit(` ${plain(text)} `, { kb: 1024, mb: 1024 ** 2, gb: 1024 ** 3 });
  const [length, unmeasured] = limit(unsized, {
    seconds: 1,
    second: 1,
    sec: 1,
    s: 1,
    minutes: 60,
    minute: 60,
    min: 60,
  });
  let rest = unmeasured;

  const state: Record<string, string[]> = {};
  const known = filters.flatMap((filter) =>
    filter.options
      ? filter.options.flatMap((option) =>
          [option.label, ...(option.words ?? [])].map((word) => ({ word, filter, id: option.id })),
        )
      : [filter.label, ...(filter.words ?? [])].map((word) => ({ word, filter, id: filter.id })),
  );
  // Longer phrases first, so "not in an album" isn't read as "album".
  known.sort((a, b) => b.word.length - a.word.length);
  for (const { word, filter, id } of known) {
    // "favourites" is also written "favourite".
    const phrase = plain(word).replace(/[.<>]/g, '\\$&');
    if (!phrase) continue;
    const match = new RegExp(` ${phrase.length > 4 ? phrase.replace(/s$/, '') : phrase}(?:e?s)? `).exec(rest);
    if (!match) continue;
    const on = state[filter.id] ?? [];
    state[filter.id] = on;
    if (!on.includes(id) && (filter.many !== false || !on.length)) on.push(id);
    rest = rest.replace(match[0], ' ');
  }

  let date: DateRange | null = null;
  for (const [pattern, read] of readers) {
    const match = pattern.exec(rest);
    if (!match) continue;
    date = read(match, now);
    rest = rest.replace(match[0], ' ');
    break;
  }
  const words = rest.split(/[\s<>]+/).filter((word) => word && !FILLER.has(word));
  return { state, date, size, length, words };
}

const within = (value: number | undefined, { least, most }: SizeLimit) =>
  value !== undefined && (least === undefined || value >= least) && (most === undefined || value <= most);

/** Check an item against the parts of a search that aren't filters. */
export function matchesQuery<T extends Photo>(
  item: T,
  query: Query,
  read: {
    text: (item: T) => string;
    bytes?: (item: T) => number | undefined;
    seconds?: (item: T) => number | undefined;
  },
): boolean {
  if (query.date && !(item.date && item.date >= query.date.from && item.date < query.date.to)) return false;
  if (query.size && !within(read.bytes?.(item), query.size)) return false;
  if (query.length && !within(read.seconds?.(item), query.length)) return false;
  if (!query.words.length) return true;
  const text = ` ${plain(read.text(item))} `;
  return query.words.every((word) => {
    // Short words have to be the whole word, or "sea" would find "season". Longer ones may be the start of one.
    const root = word.length > 3 ? word.replace(/(?:es|s)$/, '') : word;
    return (
      text.includes(` ${root}${root.length > 3 ? '' : ' '}`) ||
      text.includes(` ${root}s `) ||
      text.includes(` ${root}es `)
    );
  });
}
