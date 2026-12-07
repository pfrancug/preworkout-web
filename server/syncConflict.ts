// Sync dedupe/conflict foundations (W10 slice 1): pure content hashing for
// saved/finalized records pushed through the client outbox. Identical
// resubmission (same client UUID + identical content hash) deduplicates to
// a no-op; divergent content for one logical record keeps both rows and
// flags them via sync_conflict_at instead of overwriting (docs/conventions.md
// "Sync conflict policy").
import { createHash } from 'node:crypto';

export interface IDiaryContent {
  date: string;
  weight: number | null;
  source: string;
  healthWeight: number | null;
  kcal: number | null;
  protein: number | null;
  fat: number | null;
  carbs: number | null;
  completed: boolean;
}

export interface ICalendarContent {
  date: string;
  type: string;
  activityId: string | null;
  name: string | null;
  icon: string | null;
  color: string | null;
  time: string | null;
  timeEnd: string | null;
  note: string | null;
}

const hashParts = (parts: unknown[]): string =>
  createHash('sha256').update(JSON.stringify(parts), 'utf8').digest('hex');

/** Canonical diary content hash (field order fixed, ids/timestamps excluded). */
export const diaryContentHash = (c: IDiaryContent): string =>
  hashParts([
    c.date,
    c.weight,
    c.source,
    c.healthWeight,
    c.kcal,
    c.protein,
    c.fat,
    c.carbs,
    c.completed ? 1 : 0,
  ]);

/** Canonical calendar entry content hash (note normalized like the writer). */
export const calendarContentHash = (c: ICalendarContent): string =>
  hashParts([
    c.date,
    c.type,
    c.activityId,
    c.name,
    c.icon,
    c.color,
    c.time,
    c.timeEnd,
    c.note?.trim() ? c.note.trim() : null,
  ]);

/** Trimmed client UUID, or null when the payload carries none. */
export const normalizeClientUuid = (
  value: string | null | undefined,
): string | null => {
  const trimmed = value?.trim();

  return trimmed ? trimmed.slice(0, 128) : null;
};
