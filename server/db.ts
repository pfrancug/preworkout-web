import Database from 'better-sqlite3';
import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';

import { projectRoot } from './env.ts';

export type DB = Database.Database;

const migrationsDir = resolve(projectRoot, 'db', 'migrations');

export const resolveDbPath = (): string => {
  const configured =
    process.env.SQLITE_PATH?.trim() || './data/preworkout.sqlite';

  return isAbsolute(configured) ? configured : resolve(projectRoot, configured);
};

/** Apply pending `db/migrations/*.sql` files in name order, each in a transaction. */
const migrate = (db: DB): string[] => {
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    name TEXT PRIMARY KEY,
    applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  )`);

  const applied = new Set(
    db
      .prepare('SELECT name FROM schema_migrations')
      .all()
      .map((row) => (row as { name: string }).name),
  );

  const files = readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const newlyApplied: string[] = [];
  const record = db.prepare('INSERT INTO schema_migrations (name) VALUES (?)');

  for (const file of files) {
    if (applied.has(file)) {
      continue;
    }
    const sql = readFileSync(resolve(migrationsDir, file), 'utf-8');
    db.transaction(() => {
      db.exec(sql);
      record.run(file);
    })();
    newlyApplied.push(file);
  }

  return newlyApplied;
};

export const openDatabase = (): { db: DB; path: string; applied: string[] } => {
  const path = resolveDbPath();
  mkdirSync(dirname(path), { recursive: true });

  const db = new Database(path);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  const applied = migrate(db);

  return { db, path, applied };
};
