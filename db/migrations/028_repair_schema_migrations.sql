-- Repair the schema_migrations table and add migration checksums.
--
-- Databases created before the DDL fix in server/db.ts may hold a table built
-- from the corrupted definition (`name TEXTihRIMARY KEY`,
-- `applied_at TEXTiNOT NULL`): no PRIMARY KEY on name, applied_at nullable.
-- Databases where the table already has the correct shape (including the
-- live Turso primary, verified 2026-12-07) must pass through unchanged in
-- content. Recreating the table unconditionally satisfies both: the new
-- table gets `name TEXT NOT NULL PRIMARY KEY`, a NOT NULL applied_at with
-- the same default, and the nullable `checksum` column (sha256 hex of the
-- migration file, recorded by server/db.ts from now on; NULL here and
-- backfilled from the repo files at startup).
--
-- Existing rows are preserved: the first row per name wins (INSERT OR
-- IGNORE ... ORDER BY rowid deduplicates a keyless table), a NULL name is
-- dropped, and a NULL applied_at is replaced with the current timestamp.
-- Runs inside the per-migration transaction in server/db.ts.

DROP TABLE IF EXISTS schema_migrations_new;

CREATE TABLE schema_migrations_new (
  name TEXT NOT NULL PRIMARY KEY,
  applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  checksum TEXT
);

INSERT OR IGNORE INTO schema_migrations_new (name, applied_at, checksum)
SELECT
  name,
  COALESCE(applied_at, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  NULL
FROM schema_migrations
WHERE name IS NOT NULL
ORDER BY rowid;

DROP TABLE schema_migrations;

ALTER TABLE schema_migrations_new RENAME TO schema_migrations;
