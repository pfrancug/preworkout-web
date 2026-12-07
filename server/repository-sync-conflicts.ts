// Sync-conflict resolution (W10 slice 2): the user picks the surviving
// record of a divergent pair flagged by the write paths in
// ./repository-diary-write.ts and ./repository-calendar.ts (migration 030
// `sync_conflict_at` markers). Resolution keeps the chosen record (marker
// cleared), soft-deletes the loser (tombstone, hidden from default reads),
// and is idempotent on replay: resolving an already-resolved pair returns
// the kept record without resurrecting the loser.
import type { ICalendarEntry, IRowData } from '../shared/types.ts';
import type { EntryRow } from './repository-calendar.ts';
import type { Executor } from './repository-db.ts';
import type { DiaryRow } from './repository-diary.ts';
import type { Client } from '@libsql/client';

import { ENTRY_COLUMNS, toEntry } from './repository-calendar.ts';
import { now, queryOne, runSql, withWriteTx } from './repository-db.ts';
import { DIARY_COLUMNS, toDiary } from './repository-diary.ts';

/** One resolve request; `keepId` is the record named in the route URL. */
export type ISyncConflictResolveRequest =
  | { table: 'diary'; keepId: number; dropId: number }
  | { table: 'calendar'; keepId: string; dropId: string };

export type ISyncConflictResolveResult =
  | { outcome: 'resolved'; record: IRowData | ICalendarEntry }
  | { outcome: 'not_found' }
  | { outcome: 'invalid'; error: string };

const NOT_A_PAIR = 'Records are not a conflict pair';

interface IConflictRow {
  deleted_at?: string | null;
  sync_conflict_at?: string | null;
}

/**
 * Diary logical identity (migration 030 write path): the same date, or the
 * same client UUID when both rows carry one.
 */
const sameDiaryIdentity = (a: DiaryRow, b: DiaryRow): boolean => {
  if (a.date === b.date) {
    return true;
  }

  return Boolean(a.client_uuid) && a.client_uuid === b.client_uuid;
};

/**
 * Calendar logical identity (migration 030 write path): the same client
 * UUID, or one row's id matching the other's client UUID (legacy rows whose
 * id is the client UUID).
 */
const sameCalendarIdentity = (a: EntryRow, b: EntryRow): boolean =>
  Boolean(a.client_uuid && a.client_uuid === b.client_uuid) ||
  a.id === b.client_uuid ||
  b.id === a.client_uuid;

type ConflictPairState = 'active' | 'dropDeleted' | 'notAConflict';

/**
 * Pair state from the two markers (the kept row is known to be live):
 * - both live: an active conflict needs a marker on at least one side;
 * - loser already a tombstone: resolvable when either side still carries
 *   the marker — either the pair was already resolved (the resolution
 *   stamps the tombstone's marker, see below) or the loser was deleted
 *   while flagged and only the kept side's marker remains to clear.
 */
const pairState = (
  keep: IConflictRow,
  drop: IConflictRow,
): ConflictPairState => {
  const flagged = Boolean(keep.sync_conflict_at || drop.sync_conflict_at);
  if (!flagged) {
    return 'notAConflict';
  }

  return drop.deleted_at ? 'dropDeleted' : 'active';
};

const getDiaryRowAny = async (
  exec: Executor,
  personId: string,
  id: number,
): Promise<DiaryRow | undefined> =>
  queryOne<DiaryRow>(
    exec,
    `SELECT ${DIARY_COLUMNS} FROM diary_entries
     WHERE person_id = ? AND id = ?`,
    [personId, id],
  );

const getEntryRowAny = async (
  exec: Executor,
  personId: string,
  id: string,
): Promise<EntryRow | undefined> =>
  queryOne<EntryRow>(
    exec,
    `SELECT ${ENTRY_COLUMNS} FROM calendar_entries
     WHERE person_id = ? AND id = ?`,
    [personId, id],
  );

/**
 * Clear the kept row's conflict marker. The loser tombstone keeps (or
 * gains) a marker via COALESCE in the soft-delete below, which is what
 * makes a replay of the same request recognisable as already-resolved
 * even when originally only the kept side was flagged.
 */
const clearDiaryMarker = async (
  exec: Executor,
  personId: string,
  id: number,
  stamp: string,
): Promise<void> => {
  await runSql(
    exec,
    `UPDATE diary_entries
        SET sync_conflict_at = NULL, updated_at = ?
      WHERE person_id = ? AND id = ? AND deleted_at IS NULL`,
    [stamp, personId, id],
  );
};

const clearEntryMarker = async (
  exec: Executor,
  personId: string,
  id: string,
  stamp: string,
): Promise<void> => {
  await runSql(
    exec,
    `UPDATE calendar_entries
        SET sync_conflict_at = NULL, updated_at = ?
      WHERE person_id = ? AND id = ? AND deleted_at IS NULL`,
    [stamp, personId, id],
  );
};

const resolveDiaryConflict = async (
  exec: Executor,
  personId: string,
  keepId: number,
  dropId: number,
): Promise<ISyncConflictResolveResult> => {
  const keep = await getDiaryRowAny(exec, personId, keepId);
  const drop = await getDiaryRowAny(exec, personId, dropId);
  if (!keep || !drop) {
    return { outcome: 'not_found' };
  }
  if (keep.deleted_at) {
    return { outcome: 'invalid', error: 'Kept record is deleted' };
  }
  if (!sameDiaryIdentity(keep, drop)) {
    return { outcome: 'invalid', error: NOT_A_PAIR };
  }
  const state = pairState(keep, drop);
  if (state === 'notAConflict') {
    return { outcome: 'invalid', error: NOT_A_PAIR };
  }

  const stamp = now();
  if (state === 'active') {
    if (keep.sync_conflict_at) {
      await clearDiaryMarker(exec, personId, keepId, stamp);
    }
    await runSql(
      exec,
      `UPDATE diary_entries
          SET deleted_at = ?, updated_at = ?,
              sync_conflict_at = COALESCE(sync_conflict_at, ?)
        WHERE person_id = ? AND id = ? AND deleted_at IS NULL`,
      [stamp, stamp, stamp, personId, dropId],
    );
  } else if (keep.sync_conflict_at) {
    // Loser already gone (resolved earlier or deleted while flagged):
    // only the kept side's marker may still need clearing. No writes
    // when it is already clear, so a replay is a pure no-op.
    await clearDiaryMarker(exec, personId, keepId, stamp);
  }

  const saved = await getDiaryRowAny(exec, personId, keepId);

  return {
    outcome: 'resolved',
    record: saved
      ? toDiary(saved)
      : toDiary({ ...keep, sync_conflict_at: null }),
  };
};

const resolveCalendarConflict = async (
  exec: Executor,
  personId: string,
  keepId: string,
  dropId: string,
): Promise<ISyncConflictResolveResult> => {
  const keep = await getEntryRowAny(exec, personId, keepId);
  const drop = await getEntryRowAny(exec, personId, dropId);
  if (!keep || !drop) {
    return { outcome: 'not_found' };
  }
  if (keep.deleted_at) {
    return { outcome: 'invalid', error: 'Kept record is deleted' };
  }
  if (!sameCalendarIdentity(keep, drop)) {
    return { outcome: 'invalid', error: NOT_A_PAIR };
  }
  const state = pairState(keep, drop);
  if (state === 'notAConflict') {
    return { outcome: 'invalid', error: NOT_A_PAIR };
  }

  const stamp = now();
  if (state === 'active') {
    if (keep.sync_conflict_at) {
      await clearEntryMarker(exec, personId, keepId, stamp);
    }
    await runSql(
      exec,
      `UPDATE calendar_entries
          SET deleted_at = ?, updated_at = ?,
              sync_conflict_at = COALESCE(sync_conflict_at, ?)
        WHERE person_id = ? AND id = ? AND deleted_at IS NULL`,
      [stamp, stamp, stamp, personId, dropId],
    );
  } else if (keep.sync_conflict_at) {
    // Loser already gone (resolved earlier or deleted while flagged):
    // only the kept side's marker may still need clearing. No writes
    // when it is already clear, so a replay is a pure no-op.
    await clearEntryMarker(exec, personId, keepId, stamp);
  }

  const saved = await getEntryRowAny(exec, personId, keepId);

  return {
    outcome: 'resolved',
    record: saved
      ? toEntry(saved)
      : toEntry({ ...keep, sync_conflict_at: null }),
  };
};

/**
 * Resolve one sync-conflict pair in a single write transaction: keep the
 * chosen record (marker cleared), soft-delete the loser. Both records must
 * exist for this person and share one logical identity with a conflict
 * marker on at least one side; anything else changes no state.
 */
export const resolveSyncConflict = async (
  client: Client,
  personId: string,
  request: ISyncConflictResolveRequest,
): Promise<ISyncConflictResolveResult> =>
  withWriteTx(client, async (tx) => {
    if (request.table === 'diary') {
      return resolveDiaryConflict(tx, personId, request.keepId, request.dropId);
    }

    return resolveCalendarConflict(
      tx,
      personId,
      request.keepId,
      request.dropId,
    );
  });
