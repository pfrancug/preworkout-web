/**
 * The cloud (Turso / libSQL) database of the Vercel deploy.
 * Uses DATABASE_URL + DATABASE_TOKEN from .env (never printed); local dev
 * keeps using the SQLite file, only this script and Vercel talk to the cloud.
 *
 * Usage (npm run db:cloud -- <command>):
 *   status                 row counts per table in the cloud DB
 *   migrate                apply pending db/migrations (schema + exercise library + owner person)
 *   copy-local [--yes]     full copy of the local DB (SQLITE_PATH, default ./data/preworkout.sqlite)
 *                          to the cloud: every table's rows are REPLACED. Dry run without --yes.
 *
 * copy-local never writes the local DB: it snapshots it to a temp file
 * (read-only backup) and reads only from that copy (pending migrations are
 * applied to the copy, not to the original). Then it checks row counts per table.
 */
import type { DB } from '../server/db.ts';

import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { openDatabase, resolveDbPath } from '../server/db.ts';
import { loadEnv } from '../server/env.ts';

loadEnv();

const [command, ...flags] = process.argv.slice(2);
const confirmed = flags.includes('--yes');

const fail = (message: string): never => {
  console.error(`Error: ${message}`);
  process.exit(1);
};

if (!process.env.DATABASE_URL?.trim()) {
  fail('DATABASE_URL is not set (.env)');
}

const openCloud = () => {
  const saved = process.env.DB_DRIVER;
  process.env.DB_DRIVER = 'libsql';
  process.env.DATABASE_REPLICA_PATH ??= join(
    mkdtempSync(join(tmpdir(), 'preworkout-cloud-')),
    'replica.db',
  );
  try {
    return openDatabase();
  } finally {
    process.env.DB_DRIVER = saved;
  }
};

/** Data tables (no sqlite_*, schema_migrations, FTS tables + their shadow tables). */
const dataTables = (db: DB): string[] => {
  const rows = db
    .prepare(
      "SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
    )
    .all() as { name: string; sql: string | null }[];
  const virtual = rows
    .filter((r) => /^CREATE VIRTUAL TABLE/i.test(r.sql ?? ''))
    .map((r) => r.name);

  return rows
    .map((r) => r.name)
    .filter(
      (name) =>
        name !== 'schema_migrations' &&
        !virtual.some((v) => name === v || name.startsWith(`${v}_`)),
    );
};

const q = (name: string) => `"${name.replaceAll('"', '""')}"`;

const count = (db: DB, table: string): number =>
  (db.prepare(`SELECT COUNT(*) AS n FROM ${q(table)}`).get() as { n: number })
    .n;

/** Content fingerprint of a table (rows ordered by all columns). */
const fingerprint = (db: DB, table: string, cols: string[]): string => {
  const list = cols.map(q).join(', ');
  const rows = db
    .prepare(`SELECT ${list} FROM ${q(table)} ORDER BY ${list}`)
    .raw()
    .all();

  return createHash('sha256')
    .update(
      JSON.stringify(rows, (_k, v: unknown) =>
        Buffer.isBuffer(v) ? v.toString('base64') : v,
      ),
    )
    .digest('hex')
    .slice(0, 12);
};

const columns = (db: DB, table: string): string[] =>
  (
    db.prepare(`PRAGMA table_info(${q(table)})`).all() as { name: string }[]
  ).map((c) => c.name);

interface IForeignKey {
  table: string;
  from: string;
}

const foreignKeys = (db: DB, table: string): IForeignKey[] =>
  db.prepare(`PRAGMA foreign_key_list(${q(table)})`).all() as IForeignKey[];

/** Parents before children; self references are handled separately. */
const topoOrder = (db: DB, tables: string[]): string[] => {
  const order: string[] = [];
  const seen = new Set<string>();
  const visit = (t: string, path: Set<string>) => {
    if (seen.has(t) || path.has(t)) {
      return;
    }
    path.add(t);
    for (const fk of foreignKeys(db, t)) {
      if (fk.table !== t && tables.includes(fk.table)) {
        visit(fk.table, path);
      }
    }
    seen.add(t);
    order.push(t);
  };
  tables.forEach((t) => visit(t, new Set()));

  return order;
};

const printCounts = (label: string, db: DB) => {
  console.log(label);
  for (const t of dataTables(db)) {
    console.log(`  ${t.padEnd(28)} ${count(db, t)}`);
  }
};

const MAX_PARAMS = 900;

const copyTable = (source: DB, target: DB, table: string) => {
  // Case-insensitive: libsql may upper-case keyword-like column names (key -> KEY).
  const targetCols = new Set(
    (
      target.prepare(`PRAGMA table_info(${q(table)})`).all() as {
        name: string;
      }[]
    ).map((c) => c.name.toLowerCase()),
  );
  const cols = (
    source.prepare(`PRAGMA table_info(${q(table)})`).all() as { name: string }[]
  )
    .map((c) => c.name)
    .filter((c) => targetCols.has(c.toLowerCase()));
  const selfRefs = foreignKeys(source, table)
    .filter((fk) => fk.table === table)
    .map((fk) => fk.from);
  const pk = (
    source.prepare(`PRAGMA table_info(${q(table)})`).all() as {
      name: string;
      pk: number;
    }[]
  )
    .filter((c) => c.pk > 0)
    .map((c) => c.name);

  const rows = source
    .prepare(`SELECT ${cols.map(q).join(', ')} FROM ${q(table)}`)
    .raw()
    .all() as unknown[][];
  const perStatement = Math.max(1, Math.floor(MAX_PARAMS / cols.length));
  const placeholders = `(${cols.map(() => '?').join(', ')})`;
  const selfIdx = selfRefs.map((c) => cols.indexOf(c));

  for (let i = 0; i < rows.length; i += perStatement) {
    const chunk = rows.slice(i, i + perStatement);
    const values = chunk.flatMap((row) =>
      row.map((v, idx) => (selfIdx.includes(idx) ? null : v)),
    );
    target
      .prepare(
        `INSERT INTO ${q(table)} (${cols.map(q).join(', ')}) VALUES ${chunk.map(() => placeholders).join(', ')}`,
      )
      .run(...values);
  }

  // Second pass: self references (e.g. exercise progressions) once all rows exist.
  if (selfRefs.length > 0 && pk.length > 0) {
    const update = target.prepare(
      `UPDATE ${q(table)} SET ${selfRefs.map((c) => `${q(c)} = ?`).join(', ')} WHERE ${pk.map((c) => `${q(c)} = ?`).join(' AND ')}`,
    );
    for (const row of rows) {
      const refs = selfIdx.map((idx) => row[idx]);
      if (refs.some((v) => v !== null)) {
        update.run(...refs, ...pk.map((c) => row[cols.indexOf(c)]));
      }
    }
  }
};

type BackupDb = DB & { backup: (dest: string) => Promise<unknown> };

const copyLocal = async () => {
  const original = resolveDbPath();
  const dir = mkdtempSync(join(tmpdir(), 'preworkout-snapshot-'));
  const copy = join(dir, 'snapshot.sqlite');
  const cleanup = () => rmSync(dir, { force: true, recursive: true });
  const BetterSqlite = createRequire(import.meta.url)('better-sqlite3') as new (
    path: string,
    options?: object,
  ) => BackupDb;

  console.log(`Local DB (read-only): ${original}`);
  const live = new BetterSqlite(original, {
    fileMustExist: true,
    readonly: true,
  });
  await live.backup(copy);
  live.close();

  // Bring the snapshot to the current schema (the original is never touched).
  const savedPath = process.env.SQLITE_PATH;
  const savedDriver = process.env.DB_DRIVER;
  process.env.SQLITE_PATH = copy;
  process.env.DB_DRIVER = 'sqlite';
  const source = openDatabase();
  process.env.SQLITE_PATH = savedPath;
  process.env.DB_DRIVER = savedDriver;
  if (source.applied.length > 0) {
    console.log(`Snapshot migrated: ${source.applied.join(', ')}`);
  }

  const tables = topoOrder(source.db, dataTables(source.db));
  printCounts('Local (snapshot):', source.db);

  if (!confirmed) {
    console.log(
      '\nDry run. Re-run with --yes to REPLACE all cloud data with this copy.',
    );
    source.db.close();
    cleanup();

    return;
  }

  const target = openCloud();
  if (target.applied.length > 0) {
    console.log(`Cloud migrated: ${target.applied.join(', ')}`);
  }
  const missing = tables.filter((t) => !dataTables(target.db).includes(t));
  if (missing.length > 0) {
    fail(`cloud DB lacks tables: ${missing.join(', ')}`);
  }

  console.log('\nClearing cloud tables...');
  // People first: cascades to everything person-scoped (incl. workout_sources,
  // whose delete trigger only allows deletion together with the person/workout).
  target.db.prepare('DELETE FROM people').run();
  for (const t of [...tables].reverse()) {
    target.db.prepare(`DELETE FROM ${q(t)}`).run();
  }

  for (const t of tables) {
    const started = Date.now();
    copyTable(source.db, target.db, t);
    console.log(`  copied ${t} (${Date.now() - started} ms)`);
  }

  target.sync();
  console.log('\nVerify (local snapshot vs cloud: rows + content hash):');
  let ok = true;
  for (const t of tables) {
    const a = count(source.db, t);
    const b = count(target.db, t);
    const targetCols = columns(target.db, t).map((c) => c.toLowerCase());
    const cols = columns(source.db, t);
    const lost = cols.filter((c) => !targetCols.includes(c.toLowerCase()));
    if (lost.length > 0) {
      console.log(`  ${t}: columns missing in cloud: ${lost.join(', ')}`);
      ok = false;
    }
    const same =
      a === b &&
      fingerprint(source.db, t, cols) === fingerprint(target.db, t, cols);
    ok &&= same;
    console.log(
      `  ${t.padEnd(28)} ${String(a).padStart(6)} ${String(b).padStart(6)} ${same ? 'OK' : 'MISMATCH'}`,
    );
  }
  const fts = count(target.db, 'exercises_fts');
  const ex = count(target.db, 'exercises');
  console.log(
    `  exercises_fts (search index) ${fts} / ${ex} exercises ${fts === ex ? 'OK' : 'MISMATCH'}`,
  );
  ok &&= fts === ex;

  source.db.close();
  target.db.close();
  cleanup();
  if (!ok) {
    fail('cloud data differs from the local snapshot');
  }
  console.log('\nAll tables match (row counts and content).');
};

switch (command) {
  case 'status': {
    const { db } = openCloud();
    printCounts('Cloud DB:', db);
    db.close();
    break;
  }
  case 'migrate': {
    const { db, applied } = openCloud();
    console.log(
      applied.length > 0
        ? `Applied migrations: ${applied.join(', ')}`
        : 'Cloud DB schema is up to date.',
    );
    printCounts('Cloud DB:', db);
    db.close();
    break;
  }
  case 'copy-local':
    await copyLocal();
    break;
  default:
    fail('usage: npm run db:cloud -- status | migrate | copy-local [--yes]');
}
