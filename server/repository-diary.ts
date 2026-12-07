// Diary repository: SQL for diary_entries (extracted verbatim from
// server/repository.ts; re-exported by ./repository.ts).
import type { IRowData } from '../shared/types.ts';
import type { Executor } from './repository-db.ts';

import { queryAll, queryOne } from './repository-db.ts';
import { diaryContentHash } from './syncConflict.ts';

// Diary

export interface DiaryRow {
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
  updated_at?: string | null;
  deleted_at?: string | null;
  client_uuid?: string | null;
  content_hash?: string | null;
  sync_conflict_at?: string | null;
}

export const DIARY_COLUMNS =
  'id, date, weight, source, health_weight, kcal, protein, fat, carbs, completed, updated_at, deleted_at, client_uuid, content_hash, sync_conflict_at';

export const toDiary = (r: DiaryRow): IRowData => ({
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
  ...(r.client_uuid ? { clientUuid: r.client_uuid } : {}),
  ...(r.content_hash ? { contentHash: r.content_hash } : {}),
  ...(r.updated_at ? { updatedAt: r.updated_at } : {}),
  ...(r.sync_conflict_at ? { syncConflictAt: r.sync_conflict_at } : {}),
  ...(r.deleted_at ? { deletedAt: r.deleted_at } : {}),
});

/** Content hash of a stored row (computed, so legacy NULL hashes still compare). */
export const rowContentHash = (r: DiaryRow): string =>
  diaryContentHash({
    date: r.date,
    weight: r.weight,
    source: r.source,
    healthWeight: r.health_weight,
    kcal: r.kcal,
    protein: r.protein,
    fat: r.fat,
    carbs: r.carbs,
    completed: r.completed === 1,
  });

/** Soft-deleted rows are excluded unless `includeDeleted` is explicitly set. */
export const getDiary = async (
  client: Executor,
  personId: string,
  options: { includeDeleted?: boolean } = {},
): Promise<IRowData[]> =>
  (
    await queryAll<DiaryRow>(
      client,
      `SELECT ${DIARY_COLUMNS}
       FROM diary_entries WHERE person_id = ?
         AND (? = 1 OR deleted_at IS NULL) ORDER BY date, id`,
      [personId, options.includeDeleted ? 1 : 0],
    )
  ).map(toDiary);

export const getDiaryRow = async (
  exec: Executor,
  personId: string,
  id: number,
): Promise<DiaryRow | undefined> =>
  queryOne<DiaryRow>(
    exec,
    `SELECT ${DIARY_COLUMNS}
     FROM diary_entries WHERE person_id = ? AND id = ? AND deleted_at IS NULL`,
    [personId, id],
  );

export const getDiaryRowsByClientUuid = async (
  exec: Executor,
  personId: string,
  clientUuid: string,
): Promise<DiaryRow[]> =>
  queryAll<DiaryRow>(
    exec,
    `SELECT ${DIARY_COLUMNS} FROM diary_entries
     WHERE person_id = ? AND client_uuid = ? AND deleted_at IS NULL
     ORDER BY id`,
    [personId, clientUuid],
  );

export const getDiaryRowByDate = async (
  exec: Executor,
  personId: string,
  date: string,
): Promise<DiaryRow | undefined> => {
  const found = await queryOne<{ id: number }>(
    exec,
    `SELECT id FROM diary_entries
     WHERE person_id = ? AND date = ? AND deleted_at IS NULL
     ORDER BY id DESC LIMIT 1`,
    [personId, date],
  );

  return found ? await getDiaryRow(exec, personId, found.id) : undefined;
};

export const getDiaryRowsByDate = async (
  exec: Executor,
  personId: string,
  date: string,
): Promise<DiaryRow[]> =>
  queryAll<DiaryRow>(
    exec,
    `SELECT ${DIARY_COLUMNS} FROM diary_entries
     WHERE person_id = ? AND date = ? AND deleted_at IS NULL
     ORDER BY id`,
    [personId, date],
  );

export const nextDiaryId = async (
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
  /** Client UUID (sync dedupe identity); absent/null keeps the stored one. */
  clientUuid?: string | null;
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
