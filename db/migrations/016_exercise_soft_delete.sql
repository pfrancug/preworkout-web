-- Soft-delete for the exercise library (keep Turso rows) and keep
-- updated_at filled so the client can sync by automatic library version
-- (ETag = max(updated_at) + count). No manual version column.

ALTER TABLE exercises ADD COLUMN deleted_at TEXT;

UPDATE exercises
SET updated_at = COALESCE(
  NULLIF(updated_at, ''),
  NULLIF(created_at, ''),
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
)
WHERE updated_at IS NULL OR updated_at = '';

CREATE INDEX IF NOT EXISTS exercises_updated_at ON exercises (updated_at);
CREATE INDEX IF NOT EXISTS exercises_deleted_at ON exercises (deleted_at);

-- Soft-deleted rows must leave the FTS index; the old update trigger
-- re-inserted every row, including archived-only updates.
DROP TRIGGER IF EXISTS exercises_fts_update;
CREATE TRIGGER exercises_fts_update AFTER UPDATE ON exercises BEGIN
  DELETE FROM exercises_fts WHERE id = old.id;
  INSERT INTO exercises_fts (id, name, aliases, family, muscles, category, equipment, description)
  SELECT new.id, new.name, new.aliases, COALESCE(new.family, ''), new.muscles, new.category, new.equipment, new.description
  WHERE new.deleted_at IS NULL;
END;
