---
applyTo: 'db/migrations/**'
description: 'Use when creating or modifying SQLite schema migrations. Covers naming, structure, and how they are applied.'
---

# SQLite Migrations

## Naming

Files are numbered sequentially: `NNN_short_description.sql` (e.g. `001_init.sql`). Check the highest existing number before creating a new one. Never edit a migration that was already applied to the owner's database — add a new one.

## How they run

`server/db.ts` applies every pending `db/migrations/*.sql` file in name order on server start, each inside a transaction, and records it in the `schema_migrations` table. There is no down-migration.

## Rules

- **Plain SQL only** — one file per migration, no JS/TS migration scripts
- **Per-person data** carries `person_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE`; the owner is the fixed row `people.id = 'owner'`
- **Dates** as `TEXT` `YYYY-MM-DD`; timestamps as ISO `TEXT` (`strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`)
- **Booleans** as `INTEGER` with `CHECK (col IN (0, 1))`
- **JSON** blobs as `TEXT` (e.g. `chat_messages.parts`)
- After a schema change, update `server/repository.ts` (or `server/training/*.ts`), `shared/types.ts` / `shared/training.ts` and the `@lib/api` client together
