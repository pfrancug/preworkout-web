import type { IRow } from '@app-types/types';

export const toDateKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

export const localMidnight = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate());

export const emptyDiaryRow = (date: Date, id: number): IRow => ({
  id,
  date,
  weight: null,
  kcal: null,
  protein: null,
  fat: null,
  carbs: null,
  completed: false,
});

/** Rows that should be sent to the server — not display-only gap placeholders. */
export const isPersistableDiaryRow = (
  row: IRow,
  knownIds?: Set<number>,
): boolean =>
  (knownIds?.has(row.id) ?? false) ||
  row.completed ||
  row.weight != null ||
  row.kcal != null ||
  row.protein != null ||
  row.fat != null ||
  row.carbs != null ||
  row.healthWeight != null;

export const persistableDiaryRows = (
  rows: IRow[],
  knownIds?: Set<number>,
): IRow[] => rows.filter((row) => isPersistableDiaryRow(row, knownIds));

/**
 * Ensure today's row exists and fill every missing day from the earliest
 * existing entry through today. Placeholders are display-only and must not
 * be written to the database unless the user edits them.
 */
export const ensureTodayAndFillGaps = (rows: IRow[]): IRow[] => {
  const today = localMidnight(new Date());

  if (rows.length === 0) {
    return [emptyDiaryRow(today, Date.now())];
  }

  const sorted = [...rows].sort((a, b) => a.date.getTime() - b.date.getTime());
  const byKey = new Map<string, IRow[]>();
  for (const row of sorted) {
    const key = toDateKey(row.date);
    const group = byKey.get(key);
    if (group) {
      group.push(row);
    } else {
      byKey.set(key, [row]);
    }
  }

  const firstDate = localMidnight(sorted[0].date);
  const start = firstDate.getTime() <= today.getTime() ? firstDate : today;
  const result: IRow[] = [];
  const cursor = new Date(start);
  let added = 0;

  while (cursor.getTime() <= today.getTime()) {
    const key = toDateKey(cursor);
    const existing = byKey.get(key);
    if (existing) {
      result.push(...existing);
      byKey.delete(key);
    } else {
      result.push(
        emptyDiaryRow(new Date(cursor.getTime()), Date.now() + added),
      );
      added += 1;
    }
    cursor.setDate(cursor.getDate() + 1);
  }

  const leftovers = [...byKey.values()].flat();
  const before = leftovers
    .filter((row) => localMidnight(row.date).getTime() < start.getTime())
    .sort((a, b) => a.date.getTime() - b.date.getTime());
  const after = leftovers
    .filter((row) => localMidnight(row.date).getTime() > today.getTime())
    .sort((a, b) => a.date.getTime() - b.date.getTime());

  return [...before, ...result, ...after];
};

/** Inclusive local calendar window ending today: today-(days-1) .. today. */
export const recentCalendarDays = (days: number): Date[] => {
  const today = localMidnight(new Date());
  const count = Math.max(1, Math.round(days));
  const out: Date[] = [];
  for (let offset = count - 1; offset >= 0; offset -= 1) {
    const date = new Date(today);
    date.setDate(today.getDate() - offset);
    out.push(date);
  }

  return out;
};
