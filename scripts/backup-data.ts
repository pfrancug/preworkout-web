/**
 * Snapshot Turso data tables to backups/ before a schema change.
 * Uses DATABASE_URL + DATABASE_TOKEN from .env (never printed).
 *
 *   npx tsx scripts/backup-data.ts
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { openDatabase } from '../server/db.ts';
import { loadEnv, projectRoot } from '../server/env.ts';

loadEnv();

const TABLES = [
  'exercises',
  'workout_sessions',
  'workout_exercises',
  'workout_sets',
  'training_plans',
  'plan_days',
  'plan_exercises',
  'people',
];

const stamp = new Date()
  .toISOString()
  .replaceAll(':', '-')
  .replaceAll('.', '-');
const dir = join(projectRoot, 'backups', `turso-${stamp}`);
mkdirSync(dir, { recursive: true });

process.env.DATABASE_REPLICA_PATH = join(dir, 'replica-tmp.db');

const { db } = openDatabase();

const summary: Record<string, number> = {};
for (const table of TABLES) {
  const exists = db
    .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?")
    .get(table);
  if (!exists) {
    continue;
  }
  const rows = db.prepare(`SELECT * FROM ${table}`).all();
  writeFileSync(join(dir, `${table}.json`), JSON.stringify(rows));
  summary[table] = rows.length;
}

writeFileSync(
  join(dir, 'summary.json'),
  JSON.stringify({ stamp, tables: summary }, null, 2),
);
console.log(
  `Backup written under backups/ (${Object.keys(summary).length} tables).`,
);
