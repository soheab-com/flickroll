import { expect, it } from 'vitest';
import { dateMarks, describeDates, nameOf } from '../src/dates.js';

const now = new Date('2026-12-24T15:00');
const say = (a: string, b = a) =>
  describeDates(new Date(`${a}T10:00`), new Date(`${b}T18:00`), now, 'en-GB').replace(
    /[\s\u2009\u202f]*–[\s\u2009\u202f]*/g,
    '–',
  );
it.each([
  ['2026-12-24', '2026-12-24', 'Today'],
  ['2026-12-23', '2026-12-23', 'Yesterday'],
  ['2026-12-21', '2026-12-21', 'Monday 21 December'],
  ['2025-03-05', '2025-03-05', 'Wednesday, 5 Mar 2025'],
  ['2026-12-21', '2026-12-24', '21–24 December'],
  ['2026-11-28', '2026-12-02', '28 Nov – 2 Dec'],
  ['2026-12-01', '2026-12-24', 'December 2026'],
  ['2026-10-03', '2026-12-24', 'October – December 2026'],
  ['2025-11-03', '2026-01-24', 'Nov 2025 – Jan 2026'],
  ['2023-02-03', '2026-12-24', '2023–2026'],
])('%s to %s', (a, b, expected) =>
  expect(say(b, a).replace(',', '')).toBe(expected.replace(/ ?– ?/g, '–').replace(',', '')),
);

it('marks days up close, then weeks, months and years', () => {
  const dates = Array.from({ length: 1500 }, (_, i) => new Date(2026, 11, 24 - Math.floor(i / 2)));
  const unit = (perScreen: number) => dateMarks(dates, perScreen)?.unit;
  expect([unit(6), unit(40), unit(150), unit(900)]).toEqual(['day', 'week', 'month', 'year']);
  expect(dateMarks(dates, 900)?.at).toEqual([0, 716, 1446]);
  expect(dateMarks([dates[3]!, dates[900]!, dates[3]!], 10)).toBeNull();
  expect(dateMarks([dates[0], undefined], 10)).toBeNull();
});
it('names the units', () => {
  const date = new Date('2026-10-14T10:00');
  expect(
    (['week', 'month', 'year'] as const).map((unit) =>
      nameOf(unit, date, now, 'en-GB').replace(/[\s\u2009\u202f]*–[\s\u2009\u202f]*/g, '–'),
    ),
  ).toEqual(['12–18 October', 'October', '2026']);
});
