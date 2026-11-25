/**
 * Snapshot every Turso data table to backups/ before a schema change.
 * Uses DATABASE_URL + DATABASE_TOKEN from .env (never printed). Pending
 * migrations are NOT applied here (empty MIGRATIONS_DIR), so the snapshot is
 * the state before the next deploy migrates. The embedded replica file
 * (`replica-tmp.db`) in the same folder is a full copy of the database too.
 *
 *   npx tsx scripts/backup-data.ts
 */
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { openDatabase } from '../server/db.ts';
import { loadEnv, projectRoot } from '../server/env.ts';

loadEnv();

const stamp = new Date()
  .toISOString()
  .replaceAll(':', '-')
  .replaceAll('.', '-');
const dir = join(projectRoot, 'backups', `turso-${stamp}`);
mkdirSync(dir, { recursive: true });

process.env.DATABASE_REPLICA_PATH = join(dir, 'replica-tmp.db');
process.env.MIGRATIONS_DIR = mkdtempSync(join(tmpdir(), 'no-migrations-'));

const { db } = openDatabase();

const tables = (
  db
    .prepare(
      `SELECT name FROM sqlite_master WHERE type = 'table'
         AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\' AND name NOT LIKE 'libsql\\_%' ESCAPE '\\'
         AND name NOT LIKE '%\\_fts%' ESCAPE '\\' ORDER BY name`,
    )
    .all() as { name: string }[]
).map((r) => r.name);

const summary: Record<string, number> = {};
for (const table of tables) {
  const rows = db.prepare(`SELECT * FROM "${table}"`).all();
  writeFileSync(join(dir, `${table}.json`), JSON.stringify(rows));
  summary[table] = rows.length;
}

writeFileSync(
  join(dir, 'summary.json'),
  JSON.stringify({ stamp, tables: summary }, null, 2),
);
console.log(
  `Backup written to backups/turso-${stamp} (${tables.length} tables).`,
);
console.log(JSON.stringify(summary));
