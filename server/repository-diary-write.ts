// Diary write path: patch merge, upsert (sync dedupe/conflict semantics),
// soft delete and full-table replace. Read helpers live in
// ./repository-diary.ts; re-exported by ./repository.ts.
import type { IRowData } from '../shared/types.ts';
import type { Executor } from './repository-db.ts';
import type { DiaryRow, IDiaryPatch } from './repository-diary.ts';
import type { Client } from '@libsql/client';

import { now, queryAll, runSql, withWriteTx } from './repository-db.ts';
import {
  DIARY_COLUMNS,
  getDiaryRow,
  getDiaryRowByDate,
  getDiaryRowsByClientUuid,
  getDiaryRowsByDate,
  nextDiaryId,
  rowContentHash,
  toDiary,
} from './repository-diary.ts';
import { normalizeClientUuid } from './syncConflict.ts';

/** Merge a patch onto an existing diary row (or a new id) in memory. */
const applyDiaryPatch = (
  current: DiaryRow | undefined,
  patch: IDiaryPatch,
  id: number,
): DiaryRow => {
  const date = patch.date.split('T')[0];
  let weight =
    patch.weight !== undefined ? patch.weight : (current?.weight ?? null);
  let healthWeight =
    patch.healthWeight !== undefined
      ? patch.healthWeight
      : (current?.health_weight ?? null);
  let source: 'app' | 'health' =
    current?.source === 'health' ? 'health' : 'app';

  if (patch.source === 'health') {
    // An import must not overwrite a value the user entered in the app.
    if (source === 'app' && current?.weight != null) {
      const incoming = patch.healthWeight ?? patch.weight;
      if (
        incoming != null &&
        current.health_weight == null &&
        Math.abs((current.weight ?? 0) - incoming) < 0.05
      ) {
        // Same number as a previous untagged import: treat it as Health.
        source = 'health';
        healthWeight = incoming;
      } else if (incoming != null) {
        healthWeight = incoming;
      }
    } else {
      source = 'health';
      if (patch.healthWeight !== undefined) {
        healthWeight = patch.healthWeight;
      }
      if (patch.weight !== undefined) {
        weight = patch.weight;
      } else if (weight == null && healthWeight != null) {
        weight = healthWeight;
      }
    }
  } else if (patch.source === 'app' || patch.weight !== undefined) {
    if (patch.weight !== undefined) {
      weight = patch.weight;
    }
    if (patch.weight != null) {
      source = 'app';
    } else if (healthWeight != null) {
      source = 'health';
      weight = healthWeight;
    }
  }

  const row: DiaryRow = {
    id,
    date,
    weight,
    source,
    health_weight: healthWeight,
    kcal: patch.kcal !== undefined ? patch.kcal : (current?.kcal ?? null),
    protein:
      patch.protein !== undefined ? patch.protein : (current?.protein ?? null),
    fat: patch.fat !== undefined ? patch.fat : (current?.fat ?? null),
    carbs: patch.carbs !== undefined ? patch.carbs : (current?.carbs ?? null),
    completed:
      patch.completed !== undefined
        ? patch.completed
          ? 1
          : 0
        : (current?.completed ?? 0),
    client_uuid:
      normalizeClientUuid(patch.clientUuid) ?? current?.client_uuid ?? null,
    content_hash: null,
    sync_conflict_at: current?.sync_conflict_at ?? null,
    deleted_at: null,
    updated_at: current?.updated_at ?? null,
  };

  return { ...row, content_hash: rowContentHash(row) };
};

/**
 * Drops "not entered" values from a patch by a client that did not know the
 * day already has a row: null / false there is a default, not a clear.
 */
const withoutEmptyFields = (patch: IDiaryPatch): IDiaryPatch => {
  const filled: IDiaryPatch = { ...patch };
  for (const field of [
    'weight',
    'healthWeight',
    'kcal',
    'protein',
    'fat',
    'carbs',
  ] as const) {
    if (filled[field] === null) {
      delete filled[field];
    }
  }
  if (filled.completed === false) {
    delete filled.completed;
  }

  return filled;
};

/** `source: 'app'` describes the weight; without one it must not touch it. */
const withoutIdleSource = (patch: IDiaryPatch): IDiaryPatch => {
  if (patch.source !== 'app' || patch.weight !== undefined) {
    return patch;
  }
  const rest: IDiaryPatch = { ...patch };
  delete rest.source;

  return rest;
};

/** True when no value stored in `current` is lost or changed in `merged`. */
const keepsStoredValues = (current: DiaryRow, merged: DiaryRow): boolean => {
  // An app weight goes beside a Health weight, which stays in health_weight.
  const weightKept =
    current.weight === null ||
    merged.weight === current.weight ||
    (current.source === 'health' && merged.health_weight === current.weight);

  return (
    weightKept &&
    current.date === merged.date &&
    !(current.completed === 1 && merged.completed === 0) &&
    (['health_weight', 'kcal', 'protein', 'fat', 'carbs'] as const).every(
      (field) => current[field] === null || merged[field] === current[field],
    )
  );
};

const writeDiaryRow = async (
  exec: Executor,
  personId: string,
  row: DiaryRow,
): Promise<void> => {
  await runSql(
    exec,
    `INSERT INTO diary_entries
       (person_id, id, date, weight, source, health_weight, kcal, protein, fat, carbs, completed, updated_at, deleted_at, client_uuid, content_hash, sync_conflict_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), ?, ?, ?, ?)
     ON CONFLICT(person_id, id) DO UPDATE SET
       date = excluded.date,
       weight = excluded.weight,
       source = excluded.source,
       health_weight = excluded.health_weight,
       kcal = excluded.kcal,
       protein = excluded.protein,
       fat = excluded.fat,
       carbs = excluded.carbs,
       completed = excluded.completed,
       updated_at = excluded.updated_at,
       deleted_at = excluded.deleted_at,
       client_uuid = COALESCE(excluded.client_uuid, diary_entries.client_uuid),
       content_hash = excluded.content_hash,
       sync_conflict_at = COALESCE(excluded.sync_conflict_at, diary_entries.sync_conflict_at)`,
    [
      personId,
      row.id,
      row.date,
      row.weight,
      row.source,
      row.health_weight,
      row.kcal,
      row.protein,
      row.fat,
      row.carbs,
      row.completed,
      row.deleted_at ?? null,
      row.client_uuid ?? null,
      row.content_hash ?? null,
      row.sync_conflict_at ?? null,
    ],
  );
};

/** Flag kept-but-conflicting rows (both sides) with one shared timestamp. */
const flagDiaryConflicts = async (
  exec: Executor,
  personId: string,
  ids: number[],
  stamp: string,
): Promise<void> => {
  if (ids.length === 0) {
    return;
  }
  const placeholders = ids.map(() => '?').join(', ');

  await runSql(
    exec,
    `UPDATE diary_entries SET sync_conflict_at = ?
     WHERE person_id = ? AND deleted_at IS NULL AND id IN (${placeholders})`,
    [stamp, personId, ...ids],
  );
};

const saveAndReturn = async (
  exec: Executor,
  personId: string,
  row: DiaryRow,
): Promise<IRowData> => {
  await writeDiaryRow(exec, personId, row);
  const saved = await getDiaryRow(exec, personId, row.id);
  if (!saved) {
    throw new Error('Failed to save diary entry');
  }

  return toDiary(saved);
};

/**
 * One diary upsert with sync semantics (W10 slice 1). The logical identity
 * of a diary record is person+date (the pre-existing by-date merge), on top
 * of the client UUID when one is supplied:
 * - same client UUID + identical content hash: no-op, existing row returned
 *   (updated_at untouched);
 * - a patch that only fills fields the stored row has empty (e.g. weight on a
 *   day with nutrition) merges into that row: nothing is lost, so no conflict;
 * - same client UUID but different content, or a new client UUID for a date
 *   that already has divergent content: BOTH rows are kept (new integer id)
 *   and both are flagged with sync_conflict_at instead of overwriting;
 * - otherwise the legacy merge applies (explicit id edits and no-UUID
 *   patches, e.g. Health import, still merge by id/date in place).
 * Soft-deleted rows are invisible here; an explicit write resurrects by
 * writing a live row.
 */
const upsertDiaryEntryTx = async (
  exec: Executor,
  personId: string,
  patch: IDiaryPatch,
): Promise<IRowData> => {
  const date = patch.date.split('T')[0];
  const clientUuid = normalizeClientUuid(patch.clientUuid);
  const byUuid = clientUuid
    ? await getDiaryRowsByClientUuid(exec, personId, clientUuid)
    : [];

  if (byUuid.length > 0) {
    const base = byUuid[0]!;
    const prospective = applyDiaryPatch(
      base,
      { ...patch, clientUuid },
      base.id,
    );
    const duplicate = byUuid.find(
      (row) => rowContentHash(row) === prospective.content_hash,
    );
    if (duplicate) {
      return toDiary(duplicate);
    }
    if (byUuid.length === 1) {
      const merged = applyDiaryPatch(
        base,
        withoutIdleSource({ ...patch, clientUuid }),
        base.id,
      );
      if (keepsStoredValues(base, merged)) {
        return await saveAndReturn(exec, personId, merged);
      }
    }
    const stamp = now();
    const row: DiaryRow = {
      ...prospective,
      id: await nextDiaryId(exec, personId),
      sync_conflict_at: stamp,
    };
    const saved = await saveAndReturn(exec, personId, row);
    await flagDiaryConflicts(
      exec,
      personId,
      byUuid.map((r) => r.id),
      stamp,
    );

    return saved;
  }

  const byId =
    patch.id && patch.id > 0
      ? await getDiaryRow(exec, personId, patch.id)
      : undefined;
  const current = byId ?? (await getDiaryRowByDate(exec, personId, date));

  // A new client UUID claiming an already-logged date is a distinct record
  // from another device: identical content deduplicates, non-overlapping
  // fields merge, divergent content keeps both rows and flags the conflict
  // (person+date identity).
  if (clientUuid && current && !byId) {
    const prospective = applyDiaryPatch(
      undefined,
      { ...patch, clientUuid, date },
      await nextDiaryId(exec, personId),
    );
    const sameDateRows = await getDiaryRowsByDate(exec, personId, date);
    const duplicate = sameDateRows.find(
      (row) => rowContentHash(row) === prospective.content_hash,
    );
    if (duplicate) {
      return toDiary(duplicate);
    }
    // Days already holding several rows are left to conflict resolution.
    if (sameDateRows.length === 1) {
      const merged = applyDiaryPatch(
        current,
        withoutIdleSource(
          withoutEmptyFields({
            ...patch,
            date,
            clientUuid: current.client_uuid ?? clientUuid,
          }),
        ),
        current.id,
      );
      if (keepsStoredValues(current, merged)) {
        // A replay of an already merged patch changes nothing: no write.
        return rowContentHash(current) === merged.content_hash
          ? toDiary(current)
          : await saveAndReturn(exec, personId, merged);
      }
    }
    const stamp = now();
    const saved = await saveAndReturn(exec, personId, {
      ...prospective,
      sync_conflict_at: stamp,
    });
    await flagDiaryConflicts(
      exec,
      personId,
      sameDateRows.map((r) => r.id),
      stamp,
    );

    return saved;
  }

  const id =
    current?.id ??
    (patch.id && patch.id > 0 ? patch.id : await nextDiaryId(exec, personId));
  const row = applyDiaryPatch(current, { ...patch, date }, id);

  // Identical resubmission without a UUID match (e.g. Health re-import):
  // nothing changed, so no write and no updated_at bump.
  if (
    current &&
    row.client_uuid === (current.client_uuid ?? null) &&
    rowContentHash(current) === row.content_hash
  ) {
    return toDiary(current);
  }

  return await saveAndReturn(exec, personId, row);
};

export const upsertDiaryEntry = async (
  client: Client,
  personId: string,
  patch: IDiaryPatch,
): Promise<IRowData> =>
  withWriteTx(client, (tx) => upsertDiaryEntryTx(tx, personId, patch));

/** Save many diary patches in one transaction (Health import / outbox batch). */
export const upsertDiaryEntries = async (
  client: Client,
  personId: string,
  patches: IDiaryPatch[],
): Promise<IRowData[]> =>
  withWriteTx(client, async (tx) => {
    const written: IRowData[] = [];
    for (const patch of patches) {
      written.push(await upsertDiaryEntryTx(tx, personId, patch));
    }

    return written;
  });

/** Soft delete: the row stays as a tombstone (deleted_at) for sync clients. */
export const deleteDiaryEntry = async (
  client: Executor,
  personId: string,
  id: number,
): Promise<boolean> => {
  const changes = await runSql(
    client,
    `UPDATE diary_entries
        SET deleted_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      WHERE person_id = ? AND id = ? AND deleted_at IS NULL`,
    [personId, id],
  );

  return changes > 0;
};

export const replaceDiaryTx = async (
  exec: Executor,
  personId: string,
  rows: IRowData[],
): Promise<void> => {
  const previous = await queryAll<DiaryRow>(
    exec,
    `SELECT ${DIARY_COLUMNS} FROM diary_entries WHERE person_id = ?`,
    [personId],
  );
  const previousById = new Map(previous.map((row) => [row.id, row]));
  const previousByDate = new Map<string, DiaryRow>();
  const previousByClientUuid = new Map<string, DiaryRow>();
  for (const row of previous) {
    const byDateRow = previousByDate.get(row.date);
    if (!byDateRow || byDateRow.id < row.id) {
      previousByDate.set(row.date, row);
    }
    if (row.client_uuid && !previousByClientUuid.has(row.client_uuid)) {
      previousByClientUuid.set(row.client_uuid, row);
    }
  }

  const incomingIds: number[] = [];
  for (const r of rows) {
    const date = r.date.split('T')[0];
    const clientUuid = normalizeClientUuid(r.clientUuid);
    const prev =
      previousById.get(r.id) ??
      (clientUuid ? previousByClientUuid.get(clientUuid) : undefined) ??
      previousByDate.get(date);
    const source =
      r.source === 'health' || r.source === 'app'
        ? r.source
        : prev?.source === 'health'
          ? 'health'
          : 'app';
    const healthWeight =
      r.healthWeight !== undefined
        ? r.healthWeight
        : (prev?.health_weight ?? null);
    const row: DiaryRow = {
      id: r.id,
      date,
      weight: r.weight ?? null,
      source,
      health_weight: healthWeight,
      kcal: r.kcal ?? null,
      protein: r.protein ?? null,
      fat: r.fat ?? null,
      carbs: r.carbs ?? null,
      completed: r.completed ? 1 : 0,
      client_uuid: clientUuid ?? prev?.client_uuid ?? null,
      content_hash: null,
      sync_conflict_at: r.syncConflictAt ?? prev?.sync_conflict_at ?? null,
      deleted_at: null,
      updated_at: null,
    };
    await writeDiaryRow(exec, personId, {
      ...row,
      content_hash: rowContentHash(row),
    });
    incomingIds.push(r.id);
  }

  // Rows omitted from the full replace become tombstones instead of being
  // hard-deleted, so sync clients can learn about the deletion.
  const kept = incomingIds.filter((id, i) => incomingIds.indexOf(id) === i);
  const notKept =
    kept.length > 0 ? `AND id NOT IN (${kept.map(() => '?').join(', ')})` : '';
  await runSql(
    exec,
    `UPDATE diary_entries
        SET deleted_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      WHERE person_id = ? AND deleted_at IS NULL ${notKept}`,
    [personId, ...kept],
  );
};

/** Replace the whole diary of a person (the client saves the full table). */
export const replaceDiary = async (
  client: Client,
  personId: string,
  rows: IRowData[],
): Promise<void> => {
  await withWriteTx(client, (tx) => replaceDiaryTx(tx, personId, rows));
};
