// Diary repository: SQL for diary_entries (extracted verbatim from
// server/repository.ts; re-exported by ./repository.ts).
import type { IRowData } from '../shared/types.ts';
import type { Executor } from './repository-db.ts';
import type { Client } from '@libsql/client';

import { queryAll, queryOne, runSql, withWriteTx } from './repository-db.ts';

// Diary

interface DiaryRow {
  id: number;
  date: string;
  weight: number | null;
  source: 'app' | 'health';
  health_weight: number | null;
  kcal: number | null;
  protein: number | null;
  fat: number | null;
  carbs: number | null;
  completed: number;
  updated_at?: string;
}

const toDiary = (r: DiaryRow): IRowData => ({
  id: r.id,
  date: r.date,
  weight: r.weight,
  source: r.source === 'health' ? 'health' : 'app',
  healthWeight: r.health_weight,
  kcal: r.kcal,
  protein: r.protein,
  fat: r.fat,
  carbs: r.carbs,
  completed: r.completed === 1,
});

export const getDiary = async (
  client: Executor,
  personId: string,
): Promise<IRowData[]> =>
  (
    await queryAll<DiaryRow>(
      client,
      `SELECT id, date, weight, source, health_weight, kcal, protein, fat, carbs, completed
       FROM diary_entries WHERE person_id = ? ORDER BY date, id`,
      [personId],
    )
  ).map(toDiary);

const getDiaryRow = async (
  exec: Executor,
  personId: string,
  id: number,
): Promise<DiaryRow | undefined> =>
  queryOne<DiaryRow>(
    exec,
    `SELECT id, date, weight, source, health_weight, kcal, protein, fat, carbs, completed
     FROM diary_entries WHERE person_id = ? AND id = ?`,
    [personId, id],
  );

const nextDiaryId = async (
  exec: Executor,
  personId: string,
): Promise<number> => {
  const row = await queryOne<{ maxId: number | bigint }>(
    exec,
    'SELECT COALESCE(MAX(id), 0) AS maxId FROM diary_entries WHERE person_id = ?',
    [personId],
  );

  return Number(row!.maxId) + 1;
};

/** Fields omitted on an existing row are left unchanged. */
export interface IDiaryPatch {
  id?: number;
  date: string;
  weight?: number | null;
  source?: 'app' | 'health';
  healthWeight?: number | null;
  kcal?: number | null;
  protein?: number | null;
  fat?: number | null;
  carbs?: number | null;
  completed?: boolean;
}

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

  return {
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
  };
};

const writeDiaryRow = async (
  exec: Executor,
  personId: string,
  row: DiaryRow,
): Promise<void> => {
  await runSql(
    exec,
    `INSERT INTO diary_entries
       (person_id, id, date, weight, source, health_weight, kcal, protein, fat, carbs, completed, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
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
       updated_at = excluded.updated_at`,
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
    ],
  );
};

export const upsertDiaryEntry = async (
  client: Executor,
  personId: string,
  patch: IDiaryPatch,
): Promise<IRowData> => {
  const date = patch.date.split('T')[0];
  let current =
    patch.id && patch.id > 0
      ? await getDiaryRow(client, personId, patch.id)
      : undefined;

  if (!current && !(patch.id && patch.id > 0)) {
    const found = await queryOne<{ id: number }>(
      client,
      `SELECT id FROM diary_entries
       WHERE person_id = ? AND date = ?
       ORDER BY id DESC LIMIT 1`,
      [personId, date],
    );
    if (found) {
      current = await getDiaryRow(client, personId, found.id);
    }
  }

  const id =
    current?.id ??
    (patch.id && patch.id > 0 ? patch.id : await nextDiaryId(client, personId));

  await writeDiaryRow(client, personId, applyDiaryPatch(current, patch, id));

  const saved = await getDiaryRow(client, personId, id);
  if (!saved) {
    throw new Error('Failed to save diary entry');
  }

  return toDiary(saved);
};

/** Save many diary patches in one transaction (Health import). Idempotent by date. */
export const upsertDiaryEntries = async (
  client: Client,
  personId: string,
  patches: IDiaryPatch[],
): Promise<IRowData[]> =>
  withWriteTx(client, async (tx) => {
    const existing = await queryAll<DiaryRow>(
      tx,
      `SELECT id, date, weight, source, health_weight, kcal, protein, fat, carbs, completed
       FROM diary_entries WHERE person_id = ?`,
      [personId],
    );
    const byId = new Map(existing.map((row) => [row.id, row]));
    const byDate = new Map<string, DiaryRow>();
    for (const row of existing) {
      const previous = byDate.get(row.date);
      if (!previous || previous.id < row.id) {
        byDate.set(row.date, row);
      }
    }

    let nextId = await nextDiaryId(tx, personId);
    const written: IRowData[] = [];
    for (const patch of patches) {
      const date = patch.date.split('T')[0];
      const current =
        patch.id && patch.id > 0 ? byId.get(patch.id) : byDate.get(date);
      const id =
        current?.id ?? (patch.id && patch.id > 0 ? patch.id : nextId++);
      const row = applyDiaryPatch(current, { ...patch, date }, id);
      await writeDiaryRow(tx, personId, row);
      byId.set(id, row);
      const previous = byDate.get(row.date);
      if (!previous || previous.id <= id) {
        byDate.set(row.date, row);
      }
      written.push(toDiary(row));
    }

    return written;
  });

export const deleteDiaryEntry = async (
  client: Executor,
  personId: string,
  id: number,
): Promise<boolean> => {
  const changes = await runSql(
    client,
    'DELETE FROM diary_entries WHERE person_id = ? AND id = ?',
    [personId, id],
  );

  return changes > 0;
};

export const replaceDiaryTx = async (
  exec: Executor,
  personId: string,
  rows: IRowData[],
): Promise<void> => {
  const previous = await queryAll<{
    id: number;
    date: string;
    source: string;
    health_weight: number | null;
  }>(
    exec,
    `SELECT id, date, source, health_weight FROM diary_entries WHERE person_id = ?`,
    [personId],
  );
  const previousById = new Map(previous.map((row) => [row.id, row]));
  const previousByDate = new Map(previous.map((row) => [row.date, row]));

  await runSql(exec, 'DELETE FROM diary_entries WHERE person_id = ?', [
    personId,
  ]);
  for (const r of rows) {
    const date = r.date.split('T')[0];
    const prev = previousById.get(r.id) ?? previousByDate.get(date);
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
    await runSql(
      exec,
      `INSERT INTO diary_entries
       (person_id, id, date, weight, source, health_weight, kcal, protein, fat, carbs, completed, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`,
      [
        personId,
        r.id,
        date,
        r.weight ?? null,
        source,
        healthWeight,
        r.kcal ?? null,
        r.protein ?? null,
        r.fat ?? null,
        r.carbs ?? null,
        r.completed ? 1 : 0,
      ],
    );
  }
};

/** Replace the whole diary of a person (the client saves the full table). */
export const replaceDiary = async (
  client: Client,
  personId: string,
  rows: IRowData[],
): Promise<void> => {
  await withWriteTx(client, (tx) => replaceDiaryTx(tx, personId, rows));
};
