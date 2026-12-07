/**
 * Snapshot every Turso data table to backups/ before a schema change.
 * Uses DATABASE_URL + DATABASE_TOKEN from .env (never printed). Pending
 * migrations are NOT applied here (empty MIGRATIONS_DIR), so the snapshot is
 * the state before the next deploy migrates. Tables are read over a direct
 * Turso connection and written as JSON (no embedded replica, so a backup
 * does not count against the monthly sync quota).
 *
 *   npm run db:backup
 */
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { openDatabase } from '../server/db.ts';
import { loadEnv, projectRoot } from '../server/env.ts';
import { queryAll } from '../server/sql.ts';

loadEnv();

const stamp = new Date()
  .toISOString()
  .replaceAll(':', '-')
  .replaceAll('.', '-');
const dir = join(projectRoot, 'backups', `turso-${stamp}`);
mkdirSync(dir, { recursive: true });

process.env.MIGRATIONS_DIR = mkdtempSync(join(tmpdir(), 'no-migrations-'));

const { client } = await openDatabase();

const tables = (
  await queryAll<{ name: string }>(
    client,
    `SELECT name FROM sqlite_master WHERE type = 'table'
         AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\' AND name NOT LIKE 'libsql\\_%' ESCAPE '\\'
         AND name NOT LIKE '%\\_fts%' ESCAPE '\\' ORDER BY name`,
  )
).map((r) => r.name);

const summary: Record<string, number> = {};
for (const table of tables) {
  const quoted = `"${table.replaceAll('"', '""')}"`;
  const rows = await queryAll(client, `SELECT * FROM ${quoted}`);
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
