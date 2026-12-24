// Says when things are from, as precisely as makes sense for how much is on screen.

export type DateUnit = 'day' | 'week' | 'month' | 'year';

const DAY = 86_400_000;
const dayOf = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
/** Weeks start on Monday. */
const weekOf = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() - ((date.getDay() + 6) % 7));
const daysBetween = (a: Date, b: Date) => Math.round((dayOf(b).getTime() - dayOf(a).getTime()) / DAY);

/** The start of the day, week, month or year a date is in. */
export function startOf(unit: DateUnit, date: Date): Date {
  if (unit === 'day') return dayOf(date);
  if (unit === 'week') return weekOf(date);
  return new Date(date.getFullYear(), unit === 'month' ? date.getMonth() : 0, 1);
}

/** A stretch of time in words: a day, a week, part of a month, months or years. */
export function describeDates(a: Date, b: Date, now = new Date(), locale?: string): string {
  const [from, to] = a <= b ? [a, b] : [b, a];
  const write = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, options);
  const year = to.getFullYear() === now.getFullYear() ? {} : ({ year: 'numeric' } as const);
  if (from.getFullYear() !== to.getFullYear()) {
    // Close to New Year the months say more than two years do.
    const months = (to.getFullYear() - from.getFullYear()) * 12 + to.getMonth() - from.getMonth();
    return write(months < 6 ? { month: 'short', year: 'numeric' } : { year: 'numeric' }).formatRange(from, to);
  }
  if (from.getMonth() !== to.getMonth())
    return daysBetween(from, to) < 7
      ? write({ day: 'numeric', month: 'short', ...year }).formatRange(from, to)
      : write({ month: 'short', year: 'numeric' }).formatRange(from, to);
  const span = daysBetween(from, to);
  if (span === 0) {
    const ago = daysBetween(to, now);
    if (ago === 0 || ago === 1) {
      const word = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(-ago, 'day');
      return word[0]!.toLocaleUpperCase(locale) + word.slice(1);
    }
    return write({ weekday: 'long', day: 'numeric', month: ago < 7 && ago > 0 ? 'long' : 'short', ...year }).format(to);
  }
  if (span < 14) return write({ day: 'numeric', month: 'short', ...year }).formatRange(from, to);
  return write({ month: 'long', year: 'numeric' }).format(to);
}

/** The label where a new day, week, month or year begins. */
export function nameOf(unit: DateUnit, date: Date, now = new Date(), locale?: string): string {
  if (unit === 'day') return describeDates(date, date, now, locale);
  if (unit === 'week') {
    const start = weekOf(date);
    const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
    return describeDates(start, end, now, locale);
  }
  const options: Intl.DateTimeFormatOptions =
    unit === 'year' || date.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {};
  return new Intl.DateTimeFormat(locale, unit === 'month' ? { month: 'long', ...options } : options).format(date);
}

/**
 * Where to put labels in a list that is in order of date. It picks the smallest unit that still gives only a few labels
 * per screen, so zooming out goes from days to weeks, months and years. Nothing when the list isn't in order.
 */
export function dateMarks(
  dates: readonly (Date | undefined)[],
  perScreen: number,
): { unit: DateUnit; at: number[] } | null {
  if (dates.length < 2 || dates.some((date) => !date)) return null;
  const known = dates as readonly Date[];
  const falling = known.every((date, i) => !i || date <= known[i - 1]!);
  if (!falling && !known.every((date, i) => !i || date >= known[i - 1]!)) return null;
  for (const unit of ['day', 'week', 'month', 'year'] as const) {
    const at: number[] = [];
    let last = Number.NaN;
    known.forEach((date, i) => {
      const start = startOf(unit, date).getTime();
      if (start !== last) at.push(i);
      last = start;
    });
    if (unit === 'year' || known.length / at.length >= perScreen / 4) return { unit, at };
  }
  return null;
}
