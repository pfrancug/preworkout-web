import type { IRow } from '@app-types/types';

const toDateKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

const emptyRow = (date: Date, id: number): IRow => ({
  id,
  date,
  weight: null,
  kcal: null,
  protein: null,
  fat: null,
  carbs: null,
  completed: false,
});

const localMidnight = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate());

/**
 * Ensure today's row exists and fill any gap days between the last
 * existing entry and today with empty rows. Returns the rows sorted
 * by date ascending.
 */
export const ensureTodayAndFillGaps = (rows: IRow[]): IRow[] => {
  const today = localMidnight(new Date());
  const todayKey = toDateKey(today);

  if (rows.length === 0) {
    return [emptyRow(today, Date.now())];
  }

  const sorted = [...rows].sort((a, b) => a.date.getTime() - b.date.getTime());
  const existingKeys = new Set(sorted.map((r) => toDateKey(r.date)));

  const lastDate = localMidnight(sorted[sorted.length - 1].date);
  const newRows: IRow[] = [];

  // Walk from the day after the last entry up to and including today
  const cursor = new Date(lastDate);
  cursor.setDate(cursor.getDate() + 1);

  while (cursor <= today) {
    const key = toDateKey(cursor);
    if (!existingKeys.has(key)) {
      newRows.push(emptyRow(new Date(cursor), Date.now() + newRows.length));
    }
    cursor.setDate(cursor.getDate() + 1);
  }

  // If today already existed and no gaps, return as-is
  if (newRows.length === 0 && existingKeys.has(todayKey)) {
    return sorted;
  }

  return [...sorted, ...newRows];
};
