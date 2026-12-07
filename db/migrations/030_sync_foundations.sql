-- W10 server slice 1: sync dedupe/conflict foundations (additive only).
--
-- Backup note: run `npm run db:backup` (snapshot of the Turso primary to
-- backups/turso-<stamp>/) and confirm it completed before this migration is
-- applied by a server start, per docs/conventions.md "Schema changes".
-- Local dev and Vercel share the same Turso primary, so the first server
-- restart after this lands applies it to production data.
--
-- Inventory of the synced tables before this migration:
--   diary_entries          updated_at (022), no deleted_at, no client
--                          UUID/content hash/conflict marker; logical
--                          identity person+date (upsert merges by date),
--                          PK (person_id, integer id).
--   calendar_entries       created_at only, no updated_at/deleted_at,
--                          no content hash/conflict marker; logical
--                          identity person+id (PK), id is the client UUID
--                          when the client supplies one.
--   calendar_notes         neither updated_at nor deleted_at; logical
--                          identity person+date (PK).
--   nutrition_goals        updated_at (005), no deleted_at; PK person_id.
--   nutrition_goal_history created_at only; PK (person_id, valid_from).
--   exercises              updated_at + deleted_at (016) already present;
--                          stable content ids as PK, no conflict marker
--                          needed for this slice.
--
-- Additive and nullable only: no column is removed, renamed or retyped,
-- and every new column accepts NULL (old payloads keep working). The
-- migration runner records this file in schema_migrations inside the same
-- transaction, so it applies exactly once; on a fresh database the earlier
-- migrations create the tables first, so it is fresh-DB safe.
--
-- client_uuid/content_hash/sync_conflict_at support the server write path:
-- an identical resubmission (same client UUID + same content hash) is a
-- no-op, and divergent content for one logical record keeps both rows with
-- sync_conflict_at set instead of overwriting. client_uuid is indexed but
-- deliberately NOT unique: divergent copies share the client UUID.
-- sync_conflict_at is the conflict marker: NULL = no known conflict.

ALTER TABLE diary_entries ADD COLUMN deleted_at TEXT;
ALTER TABLE diary_entries ADD COLUMN client_uuid TEXT;
ALTER TABLE diary_entries ADD COLUMN content_hash TEXT;
ALTER TABLE diary_entries ADD COLUMN sync_conflict_at TEXT;

ALTER TABLE calendar_entries ADD COLUMN updated_at TEXT;
ALTER TABLE calendar_entries ADD COLUMN deleted_at TEXT;
ALTER TABLE calendar_entries ADD COLUMN client_uuid TEXT;
ALTER TABLE calendar_entries ADD COLUMN content_hash TEXT;
ALTER TABLE calendar_entries ADD COLUMN sync_conflict_at TEXT;

ALTER TABLE calendar_notes ADD COLUMN updated_at TEXT;
ALTER TABLE calendar_notes ADD COLUMN deleted_at TEXT;

ALTER TABLE nutrition_goals ADD COLUMN deleted_at TEXT;
ALTER TABLE nutrition_goal_history ADD COLUMN updated_at TEXT;
ALTER TABLE nutrition_goal_history ADD COLUMN deleted_at TEXT;

-- Backfill updated_at where a usable earlier stamp exists; calendar_notes
-- has no earlier stamp, so existing rows get the migration time (same
-- convention as 022 for diary_entries).
UPDATE calendar_entries
   SET updated_at = created_at
 WHERE updated_at IS NULL AND created_at != '';
UPDATE calendar_notes
   SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
 WHERE updated_at IS NULL;
UPDATE nutrition_goal_history
   SET updated_at = created_at
 WHERE updated_at IS NULL AND created_at != '';

CREATE INDEX IF NOT EXISTS diary_entries_client_uuid
  ON diary_entries (person_id, client_uuid);
CREATE INDEX IF NOT EXISTS diary_entries_deleted_at
  ON diary_entries (person_id, deleted_at);
CREATE INDEX IF NOT EXISTS calendar_entries_client_uuid
  ON calendar_entries (person_id, client_uuid);
CREATE INDEX IF NOT EXISTS calendar_entries_updated_at
  ON calendar_entries (person_id, updated_at);
CREATE INDEX IF NOT EXISTS calendar_entries_deleted_at
  ON calendar_entries (person_id, deleted_at);
CREATE INDEX IF NOT EXISTS calendar_notes_deleted_at
  ON calendar_notes (person_id, deleted_at);
