import type { DraftKind, IDraft } from '../../shared/drafts.ts';
import type { DB } from '../db.ts';

interface DraftRow {
  kind: DraftKind;
  entity_key: string;
  data: string;
  updated_at: string;
}

export const getDraft = (
  db: DB,
  personId: string,
  kind: DraftKind,
  key: string,
): IDraft | null => {
  const row = db
    .prepare(
      `SELECT kind, entity_key, data, updated_at FROM drafts
       WHERE person_id = ? AND kind = ? AND entity_key = ?`,
    )
    .get(personId, kind, key) as DraftRow | undefined;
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
export const saveDraft = (
  db: DB,
  personId: string,
  kind: DraftKind,
  key: string,
  data: unknown,
  updatedAt: string,
): void => {
  db.prepare(
    `INSERT INTO drafts (person_id, kind, entity_key, data, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (person_id, kind, entity_key) DO UPDATE
       SET data = excluded.data, updated_at = excluded.updated_at
       WHERE excluded.updated_at >= drafts.updated_at`,
  ).run(personId, kind, key, JSON.stringify(data), updatedAt);
};

export const deleteDraft = (
  db: DB,
  personId: string,
  kind: DraftKind,
  key: string,
): void => {
  db.prepare(
    'DELETE FROM drafts WHERE person_id = ? AND kind = ? AND entity_key = ?',
  ).run(personId, kind, key);
};
