// Calendar entries and notes: SQL plus sync dedupe/conflict write
// semantics (W10 slice 1). Re-exported by ./repository.ts.
import type {
  ICalendarEntries,
  ICalendarEntry,
  ICalendarNotes,
} from '../shared/types.ts';
import type { Executor } from './repository-db.ts';
import type { Client } from '@libsql/client';

import { randomUUID } from 'node:crypto';

import {
  now,
  queryAll,
  queryOne,
  runSql,
  withWriteTx,
} from './repository-db.ts';
import { calendarContentHash, normalizeClientUuid } from './syncConflict.ts';

// Calendar entries

export interface EntryRow {
  id: string;
  date: string;
  type: ICalendarEntry['type'];
  activity_id: string | null;
  name: string | null;
  icon: string | null;
  color: string | null;
  time: string | null;
  time_end: string | null;
  note: string | null;
  updated_at: string | null;
  deleted_at: string | null;
  client_uuid: string | null;
  content_hash: string | null;
  sync_conflict_at: string | null;
}

export const ENTRY_COLUMNS =
  'id, date, type, activity_id, name, icon, color, time, time_end, note, updated_at, deleted_at, client_uuid, content_hash, sync_conflict_at';

export const toEntry = (r: EntryRow): ICalendarEntry => ({
  id: r.id,
  type: r.type,
  time: r.time,
  ...(r.activity_id != null ? { activityId: r.activity_id } : {}),
  ...(r.name != null ? { name: r.name } : {}),
  ...(r.icon != null ? { icon: r.icon } : {}),
  ...(r.color != null ? { color: r.color } : {}),
  ...(r.time_end != null ? { timeEnd: r.time_end } : {}),
  ...(r.note != null ? { note: r.note } : {}),
  ...(r.client_uuid ? { clientUuid: r.client_uuid } : {}),
  ...(r.content_hash ? { contentHash: r.content_hash } : {}),
  ...(r.updated_at ? { updatedAt: r.updated_at } : {}),
  ...(r.sync_conflict_at ? { syncConflictAt: r.sync_conflict_at } : {}),
  ...(r.deleted_at ? { deletedAt: r.deleted_at } : {}),
});

const entryRowContent = (r: EntryRow) =>
  calendarContentHash({
    date: r.date,
    type: r.type,
    activityId: r.activity_id,
    name: r.name,
    icon: r.icon,
    color: r.color,
    time: r.time,
    timeEnd: r.time_end,
    note: r.note,
  });

/** Soft-deleted rows are excluded unless `includeDeleted` is explicitly set. */
export const getCalendarEntries = async (
  client: Executor,
  personId: string,
  from: string | null = null,
  to: string | null = null,
  options: { includeDeleted?: boolean } = {},
): Promise<ICalendarEntries> => {
  const rows = await queryAll<EntryRow>(
    client,
    `SELECT ${ENTRY_COLUMNS}
     FROM calendar_entries WHERE person_id = ?
       AND (? IS NULL OR date >= ?) AND (? IS NULL OR date <= ?)
       AND (? = 1 OR deleted_at IS NULL)
     ORDER BY date, rowid`,
    [personId, from, from, to, to, options.includeDeleted ? 1 : 0],
  );

  const result: ICalendarEntries = {};
  for (const r of rows) {
    (result[r.date] ??= {})[r.id] = toEntry(r);
  }

  return result;
};

export const insertEntry = async (
  exec: Executor,
  personId: string,
  date: string,
  entry: ICalendarEntry,
): Promise<void> => {
  const note = entry.note?.trim() ? entry.note.trim() : null;
  await runSql(
    exec,
    `INSERT INTO calendar_entries
       (person_id, id, date, type, activity_id, name, icon, color, time, time_end, note,
        updated_at, deleted_at, client_uuid, content_hash, sync_conflict_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
        strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), NULL, ?, ?, ?)`,
    [
      personId,
      entry.id,
      date,
      entry.type,
      entry.activityId ?? null,
      entry.name ?? null,
      entry.icon ?? null,
      entry.color ?? null,
      entry.time ?? null,
      entry.timeEnd ?? null,
      note,
      entry.clientUuid ?? entry.id,
      calendarContentHash({
        date,
        type: entry.type,
        activityId: entry.activityId ?? null,
        name: entry.name ?? null,
        icon: entry.icon ?? null,
        color: entry.color ?? null,
        time: entry.time ?? null,
        timeEnd: entry.timeEnd ?? null,
        note,
      }),
      entry.syncConflictAt ?? null,
    ],
  );
};

const getEntryRow = async (
  exec: Executor,
  personId: string,
  entryId: string,
): Promise<EntryRow | undefined> =>
  queryOne<EntryRow>(
    exec,
    `SELECT ${ENTRY_COLUMNS} FROM calendar_entries
     WHERE person_id = ? AND id = ? AND deleted_at IS NULL`,
    [personId, entryId],
  );

/**
 * Create a calendar entry with sync semantics (W10 slice 1). The logical
 * identity of a calendar record is person+id — the existing PK, so the
 * client UUID (supplied `id` or `clientUuid`) is that identity; several
 * entries per date/type are legitimate separate records:
 * - same client UUID + identical content hash: no-op, existing entry
 *   returned (updated_at untouched);
 * - same client UUID but different content: BOTH entries are kept (the new
 *   one under a fresh server id, same client_uuid) and both are flagged
 *   with sync_conflict_at instead of overwriting.
 * Without a client UUID the legacy server-generated id is used.
 */
const createCalendarEntryTx = async (
  client: Executor,
  personId: string,
  date: string,
  data: Omit<ICalendarEntry, 'id'> & { id?: string },
): Promise<ICalendarEntry> => {
  const clientUuid =
    normalizeClientUuid(data.clientUuid) ?? normalizeClientUuid(data.id);

  if (clientUuid) {
    const candidates = await queryAll<EntryRow>(
      client,
      `SELECT ${ENTRY_COLUMNS} FROM calendar_entries
       WHERE person_id = ? AND deleted_at IS NULL
         AND (client_uuid = ? OR id = ?) ORDER BY rowid`,
      [personId, clientUuid, clientUuid],
    );
    const incomingHash = calendarContentHash({
      date,
      type: data.type,
      activityId: data.activityId ?? null,
      name: data.name ?? null,
      icon: data.icon ?? null,
      color: data.color ?? null,
      time: data.time ?? null,
      timeEnd: data.timeEnd ?? null,
      note: data.note ?? null,
    });
    const duplicate = candidates.find(
      (row) => entryRowContent(row) === incomingHash,
    );
    if (duplicate) {
      return toEntry(duplicate);
    }

    if (candidates.length > 0) {
      const stamp = now();
      const entry: ICalendarEntry = {
        ...data,
        id: randomUUID(),
        clientUuid,
        syncConflictAt: stamp,
      };
      await insertEntry(client, personId, date, entry);
      const placeholders = candidates.map(() => '?').join(', ');
      await runSql(
        client,
        `UPDATE calendar_entries SET sync_conflict_at = ?
         WHERE person_id = ? AND deleted_at IS NULL AND id IN (${placeholders})`,
        [stamp, personId, ...candidates.map((r) => r.id)],
      );
      const saved = await getEntryRow(client, personId, entry.id);

      return saved ? toEntry(saved) : entry;
    }

    // A soft-deleted row may already hold this id (tombstone): resurrect it
    // in place instead of colliding with the PK on insert.
    const tombstone = await queryOne<EntryRow>(
      client,
      `SELECT ${ENTRY_COLUMNS} FROM calendar_entries
       WHERE person_id = ? AND id = ? AND deleted_at IS NOT NULL`,
      [personId, clientUuid],
    );
    if (tombstone) {
      await runSql(
        client,
        `UPDATE calendar_entries
            SET date = ?, type = ?, activity_id = ?, name = ?, icon = ?,
                color = ?, time = ?, time_end = ?, note = ?,
                updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
                deleted_at = NULL, client_uuid = ?, content_hash = ?,
                sync_conflict_at = NULL
          WHERE person_id = ? AND id = ?`,
        [
          date,
          data.type,
          data.activityId ?? null,
          data.name ?? null,
          data.icon ?? null,
          data.color ?? null,
          data.time ?? null,
          data.timeEnd ?? null,
          data.note?.trim() ? data.note.trim() : null,
          clientUuid,
          incomingHash,
          personId,
          clientUuid,
        ],
      );
      const saved = await getEntryRow(client, personId, clientUuid);

      return saved ? toEntry(saved) : { ...data, id: clientUuid, clientUuid };
    }

    const entry: ICalendarEntry = { ...data, id: clientUuid, clientUuid };
    await insertEntry(client, personId, date, entry);
    const saved = await getEntryRow(client, personId, entry.id);

    return saved ? toEntry(saved) : entry;
  }

  const entry: ICalendarEntry = { ...data, id: randomUUID() };
  await insertEntry(client, personId, date, entry);
  const saved = await getEntryRow(client, personId, entry.id);

  return saved ? toEntry(saved) : entry;
};

/**
 * Check-then-insert-then-flag must be atomic: two concurrent divergent
 * pushes for the same client UUID would otherwise race past the duplicate
 * check and collide on the PK instead of flagging a sync conflict.
 */
export const createCalendarEntry = async (
  client: Client,
  personId: string,
  date: string,
  data: Omit<ICalendarEntry, 'id'> & { id?: string },
): Promise<ICalendarEntry> =>
  withWriteTx(client, (tx) => createCalendarEntryTx(tx, personId, date, data));

/**
 * Patches one entry; `date` moves it to another day under the same id.
 * False when the entry does not exist, 'linked' when a move is refused
 * because a workout belongs to the entry (the workout has its own date).
 */
export const updateCalendarEntry = async (
  client: Executor,
  personId: string,
  entryId: string,
  patch: {
    date?: string;
    note?: string;
    time?: string | null;
    timeEnd?: string | null;
  },
): Promise<boolean | 'linked'> => {
  const current = await getEntryRow(client, personId, entryId);
  if (!current) {
    return false;
  }

  const sets: string[] = [];
  const values: (string | null)[] = [];

  if (patch.date !== undefined && patch.date !== current.date) {
    const workout = await queryOne(
      client,
      `SELECT 1 FROM workout_sessions
       WHERE person_id = ? AND calendar_entry_id = ? LIMIT 1`,
      [personId, entryId],
    );
    if (workout) {
      return 'linked';
    }
    sets.push('date = ?');
    values.push(patch.date);
  }

  if (patch.note !== undefined) {
    sets.push('note = ?');
    values.push(patch.note.trim() ? patch.note.trim() : null);
  }
  if (patch.time !== undefined) {
    sets.push('time = ?');
    values.push(patch.time);
  }
  if (patch.timeEnd !== undefined) {
    sets.push('time_end = ?');
    values.push(patch.timeEnd);
  }
  if (sets.length === 0) {
    return true;
  }

  const patched: EntryRow = {
    ...current,
    date: patch.date ?? current.date,
    note:
      patch.note !== undefined
        ? patch.note.trim()
          ? patch.note.trim()
          : null
        : current.note,
    time: patch.time !== undefined ? patch.time : current.time,
    time_end: patch.timeEnd !== undefined ? patch.timeEnd : current.time_end,
  };
  if (entryRowContent(patched) === entryRowContent(current)) {
    return true;
  }

  sets.push("updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')");
  sets.push('content_hash = ?');
  values.push(entryRowContent(patched));

  const changes = await runSql(
    client,
    `UPDATE calendar_entries SET ${sets.join(', ')}
     WHERE person_id = ? AND id = ? AND deleted_at IS NULL`,
    [...values, personId, entryId],
  );

  return changes > 0;
};

/** Soft delete: the row stays as a tombstone (deleted_at) for sync clients. */
export const deleteCalendarEntry = async (
  client: Executor,
  personId: string,
  entryId: string,
): Promise<void> => {
  await runSql(
    client,
    `UPDATE calendar_entries
        SET deleted_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      WHERE person_id = ? AND id = ? AND deleted_at IS NULL`,
    [personId, entryId],
  );
};

// Calendar notes

/** Soft-deleted notes are excluded unless `includeDeleted` is explicitly set. */
export const getCalendarNotes = async (
  client: Executor,
  personId: string,
  from: string | null = null,
  to: string | null = null,
  options: { includeDeleted?: boolean } = {},
): Promise<ICalendarNotes> => {
  const rows = await queryAll<{ date: string; note: string }>(
    client,
    `SELECT date, note FROM calendar_notes WHERE person_id = ?
       AND (? IS NULL OR date >= ?) AND (? IS NULL OR date <= ?)
       AND (? = 1 OR deleted_at IS NULL)
     ORDER BY date`,
    [personId, from, from, to, to, options.includeDeleted ? 1 : 0],
  );

  return Object.fromEntries(rows.map((r) => [r.date, r.note]));
};

export const saveCalendarNote = async (
  exec: Executor,
  personId: string,
  date: string,
  note: string,
): Promise<void> => {
  if (!note.trim()) {
    // Soft delete: keep a tombstone so sync clients learn about the removal.
    await runSql(
      exec,
      `UPDATE calendar_notes
          SET deleted_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
              updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE person_id = ? AND date = ? AND deleted_at IS NULL`,
      [personId, date],
    );

    return;
  }
  await runSql(
    exec,
    `INSERT INTO calendar_notes (person_id, date, note, updated_at, deleted_at)
     VALUES (?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), NULL)
     ON CONFLICT (person_id, date) DO UPDATE SET note = excluded.note,
       updated_at = excluded.updated_at, deleted_at = NULL`,
    [personId, date, note.trim()],
  );
};
