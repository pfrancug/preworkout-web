import type { DraftKind, IDraft } from '../../shared/drafts.ts';
import type { Executor } from '../sql.ts';

import { queryOne, runSql } from '../sql.ts';

interface DraftRow {
  kind: DraftKind;
  entity_key: string;
  data: string;
  updated_at: string;
}

export const getDraft = async (
  client: Executor,
  personId: string,
  kind: DraftKind,
  key: string,
): Promise<IDraft | null> => {
  const row = await queryOne<DraftRow>(
    client,
    `SELECT kind, entity_key, data, updated_at FROM drafts
       WHERE person_id = ? AND kind = ? AND entity_key = ?`,
    [personId, kind, key],
  );
  if (!row) {
    return null;
  }
  try {
    return {
      kind: row.kind,
      key: row.entity_key,
      data: JSON.parse(row.data) as unknown,
      updatedAt: row.updated_at,
    };
  } catch {
    return null;
  }
};

/** Upsert; an older change (late request) never overwrites a newer one. */
export const saveDraft = async (
  client: Executor,
  personId: string,
  kind: DraftKind,
  key: string,
  data: unknown,
  updatedAt: string,
): Promise<void> => {
  await runSql(
    client,
    `INSERT INTO drafts (person_id, kind, entity_key, data, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (person_id, kind, entity_key) DO UPDATE
       SET data = excluded.data, updated_at = excluded.updated_at
       WHERE excluded.updated_at >= drafts.updated_at`,
    [personId, kind, key, JSON.stringify(data), updatedAt],
  );
};

export const deleteDraft = async (
  client: Executor,
  personId: string,
  kind: DraftKind,
  key: string,
): Promise<void> => {
  await runSql(
    client,
    'DELETE FROM drafts WHERE person_id = ? AND kind = ? AND entity_key = ?',
    [personId, kind, key],
  );
};
