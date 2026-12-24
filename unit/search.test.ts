import { describe, expect, it } from 'vitest';
import { type Filter, passes, toggled } from '../src/filters.js';
import { matchesQuery, readQuery } from '../src/search.js';
import type { Photo } from '../src/types.js';

interface Item extends Photo {
  type: string;
  fav: boolean;
  tags: string;
  bytes: number;
}
const make = (id: string, type: string, date: string, tags: string, bytes = 1e6, fav = false): Item => ({
  id,
  src: '',
  width: 1,
  height: 1,
  type,
  tags,
  bytes,
  fav,
  date: new Date(date),
});
const items = [
  make('1', 'png', '2026-10-05T12:00', 'red boat sea', 6e6, true),
  make('2', 'mp4', '2026-10-20T12:00', 'concert lights', 9e6),
  make('3', 'png', '2026-11-28T12:00', 'café leaves season', 2e5),
  make('4', 'gif', '2026-12-24T09:00', 'loading boats', 4e5, true),
];
const filters: Filter<Item>[] = [
  { id: 'fav', label: 'Favourites', words: ['favorite', 'liked'], test: (item) => item.fav },
  {
    id: 'kind',
    label: 'Kind',
    options: [
      { id: 'video', label: 'Videos', words: ['video', 'clip'], test: (item) => item.type === 'mp4' },
      { id: 'gif', label: 'GIFs', words: ['gif'], test: (item) => item.type === 'gif' },
      { id: 'png', label: 'PNG', test: (item) => item.type === 'png' },
    ],
  },
  { id: 'loose', label: 'Not in an album', test: () => true },
];
const now = new Date('2026-12-24T15:00');
const search = (text: string) => {
  const query = readQuery(text, filters, now);
  return items
    .filter(
      (item) =>
        passes(item, filters, query.state) && matchesQuery(item, query, { text: (i) => i.tags, bytes: (i) => i.bytes }),
    )
    .map((item) => item.id);
};

describe('searching with a sentence', () => {
  it.each([
    ['videos from october', ['2']],
    ['show me my favourite pictures', ['1', '4']],
    ['liked gifs', ['4']],
    ['png over 5 mb', ['1']],
    ['smaller than 500 kb', ['3', '4']],
    ['boats', ['1', '4']],
    ['the red boat at sea', ['1']],
    ['cafe', ['3']],
    ['sea', ['1']],
    ['last month', ['3']],
    ['today', ['4']],
    ['october 2025', []],
    ['last autumn', ['1', '2', '3']],
    ['clips or gifs', ['2', '4']],
    ['', ['1', '2', '3', '4']],
    ['zebra', []],
  ])('%s', (text, expected) => expect(search(text)).toEqual(expected));

  it('reads long phrases before short ones', () => {
    const query = readQuery('not in an album', filters, now);
    expect(query.state).toEqual({ loose: ['loose'] });
    expect(query.words).toEqual([]);
  });
  it('knows which october is meant, and names what it understood', () => {
    expect(readQuery('october', filters, new Date('2026-03-01')).date?.label).toBe('October 2025');
    expect(readQuery('longer than 10 seconds', filters, now).length).toEqual({ label: 'Over 10 seconds', least: 10 });
    expect(readQuery('over 2 mb', filters, now).size?.label).toBe('Over 2 MB');
  });
});

describe('filters', () => {
  const kind = filters[1]!;
  it('add up between filters and widen within one', () => {
    let state = toggled({}, kind, 'png');
    state = toggled(state, kind, 'gif');
    expect(items.filter((item) => passes(item, filters, state)).map((item) => item.id)).toEqual(['1', '3', '4']);
    state = toggled(state, filters[0]!);
    expect(items.filter((item) => passes(item, filters, state)).map((item) => item.id)).toEqual(['1', '4']);
    expect(toggled(toggled(toggled(state, kind, 'png'), kind, 'gif'), filters[0]!)).toEqual({});
  });
});
