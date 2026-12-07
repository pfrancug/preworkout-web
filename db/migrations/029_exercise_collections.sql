-- Per-person exercise collections selection (exercise datasets shown in the
-- exercise pickers). Stored on the person row next to the other settings;
-- there is no per-person key/value store (user_preferences is per account).
--
-- Backup note: run `npm run db:backup` (snapshot of the Turso primary to
-- backups/turso-<stamp>/) and confirm it completed before this migration is
-- applied by a server start, per docs/conventions.md "Schema changes".
-- Additive only: NULL = no stored selection (all collections), existing
-- rows and tables are untouched.

ALTER TABLE people ADD COLUMN exercise_collections TEXT;
