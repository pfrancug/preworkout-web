import type { IDateRange } from '../../shared/analytics.ts';

const DAY_MS = 86_400_000;
export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const toUtc = (key: string) => Date.parse(`${key}T00:00:00Z`);
const fromUtc = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Today in the machine's local time zone, YYYY-MM-DD. */
export const todayKey = (): string => new Date().toLocaleDateString('sv-SE');

export const addDays = (key: string, days: number): string =>
  fromUtc(toUtc(key) + days * DAY_MS);

/** Whole days from `a` to `b` (b - a). */
export const diffDays = (a: string, b: string): number =>
  Math.round((toUtc(b) - toUtc(a)) / DAY_MS);

export const isDate = (value: unknown): value is string =>
  typeof value === 'string' &&
  DATE_RE.test(value) &&
  !Number.isNaN(toUtc(value));

/**
 * Range ending at `to` (default today): explicit `from`, or the last `days`
 * days (default 28). Clamped to 1..730 days.
 */
export const resolveRange = (input: {
  from?: string | null;
  to?: string | null;
  days?: number | null;
}): IDateRange => {
  const to = isDate(input.to) ? input.to : todayKey();
  let days = Math.round(input.days ?? 28);
  if (isDate(input.from) && input.from <= to) {
    days = diffDays(input.from, to) + 1;
  }
  days = Math.min(Math.max(days, 1), 730);

  return { from: addDays(to, -(days - 1)), to, days };
};

/** Same-length range right before `range`. */
export const previousRange = (range: IDateRange): IDateRange => {
  const to = addDays(range.from, -1);

  return { from: addDays(to, -(range.days - 1)), to, days: range.days };
};

export const round = (value: number | null, digits = 1): number | null => {
  if (value === null || !Number.isFinite(value)) {
    return null;
  }
  const f = 10 ** digits;

  return Math.round(value * f) / f;
};

export const mean = (values: number[]): number | null =>
  values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
