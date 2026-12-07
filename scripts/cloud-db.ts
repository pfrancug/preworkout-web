/**
 * The cloud (Turso / libSQL) database of the Vercel deploy.
 * Uses DATABASE_URL + DATABASE_TOKEN from .env (never printed). Local dev
 * and Vercel now share this Turso database.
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
import type { Client } from '@libsql/client';

import { createHash } from 'node:crypto';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { openDatabase, resolveDbPath } from '../server/db.ts';
import { loadEnv } from '../server/env.ts';
import { queryAll, queryOne, runSql } from '../server/sql.ts';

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

const openCloud = async () => await openDatabase();

/** Data tables (no sqlite_*, schema_migrations, FTS tables + their shadow tables). */
const dataTables = async (client: Client): Promise<string[]> => {
  const rows = await queryAll<{ name: string; sql: string | null }>(
    client,
    "SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
  );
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

const count = async (client: Client, table: string): Promise<number> =>
  Number(
    (await queryOne<{ n: number }>(
      client,
      `SELECT COUNT(*) AS n FROM ${q(table)}`,
    ))!.n,
  );

/** Content fingerprint of a table (rows ordered by all columns). */
const fingerprint = async (
  client: Client,
  table: string,
  cols: string[],
): Promise<string> => {
  const list = cols.map(q).join(', ');
  const result = await client.execute(
    `SELECT ${list} FROM ${q(table)} ORDER BY ${list}`,
  );
  const rows = result.rows.map((row) => result.columns.map((col) => row[col]));

  return createHash('sha256')
    .update(
      JSON.stringify(rows, (_k, v: unknown) =>
        v instanceof Uint8Array ? Buffer.from(v).toString('base64') : v,
      ),
    )
    .digest('hex')
    .slice(0, 12);
};

const columns = async (client: Client, table: string): Promise<string[]> =>
  (
    await queryAll<{ name: string }>(client, `PRAGMA table_info(${q(table)})`)
  ).map((c) => c.name);

interface IForeignKey {
  table: string;
  from: string;
}

const foreignKeys = async (
  client: Client,
  table: string,
): Promise<IForeignKey[]> =>
  queryAll<IForeignKey>(client, `PRAGMA foreign_key_list(${q(table)})`);

/** Parents before children; self references are handled separately. */
const topoOrder = async (
  client: Client,
  tables: string[],
): Promise<string[]> => {
  const order: string[] = [];
  const seen = new Set<string>();
  const visit = async (t: string, path: Set<string>): Promise<void> => {
    if (seen.has(t) || path.has(t)) {
      return;
    }
    path.add(t);
    for (const fk of await foreignKeys(client, t)) {
      if (fk.table !== t && tables.includes(fk.table)) {
        await visit(fk.table, path);
      }
    }
    seen.add(t);
    order.push(t);
  };
  for (const t of tables) {
    await visit(t, new Set());
  }

  return order;
};

const printCounts = async (label: string, client: Client): Promise<void> => {
  console.log(label);
  for (const t of await dataTables(client)) {
    console.log(`  ${t.padEnd(28)} ${await count(client, t)}`);
  }
};

const MAX_PARAMS = 900;

const copyTable = async (
  source: Client,
  target: Client,
  table: string,
): Promise<void> => {
  // Case-insensitive: libsql may upper-case keyword-like column names (key -> KEY).
  const targetCols = new Set(
    (
      await queryAll<{ name: string }>(target, `PRAGMA table_info(${q(table)})`)
    ).map((c) => c.name.toLowerCase()),
  );
  const cols = (
    await queryAll<{ name: string }>(source, `PRAGMA table_info(${q(table)})`)
  )
    .map((c) => c.name)
    .filter((c) => targetCols.has(c.toLowerCase()));
  const selfRefs = (await foreignKeys(source, table))
    .filter((fk) => fk.table === table)
    .map((fk) => fk.from);
  const pk = (
    await queryAll<{ name: string; pk: number }>(
      source,
      `PRAGMA table_info(${q(table)})`,
    )
  )
    .filter((c) => c.pk > 0)
    .map((c) => c.name);

  const result = await source.execute(
    `SELECT ${cols.map(q).join(', ')} FROM ${q(table)}`,
  );
  const rows: unknown[][] = result.rows.map((row) =>
    result.columns.map((col) => row[col]),
  );
  const perStatement = Math.max(1, Math.floor(MAX_PARAMS / cols.length));
  const placeholders = `(${cols.map(() => '?').join(', ')})`;
  const selfIdx = selfRefs.map((c) => cols.indexOf(c));

  for (let i = 0; i < rows.length; i += perStatement) {
    const chunk = rows.slice(i, i + perStatement);
    const values = chunk.flatMap((row) =>
      row.map((v, idx) => (selfIdx.includes(idx) ? null : v)),
    );
    await runSql(
      target,
      `INSERT INTO ${q(table)} (${cols.map(q).join(', ')}) VALUES ${chunk.map(() => placeholders).join(', ')}`,
      values as Array<string | number | bigint | Uint8Array | null>,
    );
  }

  // Second pass: self references (e.g. exercise progressions) once all rows exist.
  if (selfRefs.length > 0 && pk.length > 0) {
    const updateSql = `UPDATE ${q(table)} SET ${selfRefs.map((c) => `${q(c)} = ?`).join(', ')} WHERE ${pk.map((c) => `${q(c)} = ?`).join(' AND ')}`;
    for (const row of rows) {
      const refs = selfIdx.map((idx) => row[idx]);
      if (refs.some((v) => v !== null)) {
        await runSql(target, updateSql, [
          ...(refs as Array<string | number | bigint | Uint8Array | null>),
          ...(pk.map((c) => row[cols.indexOf(c)]) as Array<
            string | number | bigint | Uint8Array | null
          >),
        ]);
      }
    }
  }
};

const copyLocal = async () => {
  const original = resolveDbPath();
  const dir = mkdtempSync(join(tmpdir(), 'preworkout-snapshot-'));
  const copy = join(dir, 'snapshot.sqlite');
  const cleanup = () => rmSync(dir, { force: true, recursive: true });

  console.log(`Local DB (read-only): ${original}`);
  copyFileSync(original, copy);

  // Bring the snapshot to the current schema (the original is never touched).
  const savedUrl = process.env.DATABASE_URL;
  const savedToken = process.env.DATABASE_TOKEN;
  process.env.DATABASE_URL = `file:${copy}`;
  delete process.env.DATABASE_TOKEN;
  const source = await openDatabase();
  process.env.DATABASE_URL = savedUrl;
  if (savedToken) {
    process.env.DATABASE_TOKEN = savedToken;
  }

  if (source.applied.length > 0) {
    console.log(`Snapshot migrated: ${source.applied.join(', ')}`);
  }

  const tables = await topoOrder(
    source.client,
    await dataTables(source.client),
  );
  await printCounts('Local (snapshot):', source.client);

  if (!confirmed) {
    console.log(
      '\nDry run. Re-run with --yes to REPLACE all cloud data with this copy.',
    );
    source.client.close();
    cleanup();

    return;
  }

  const target = await openCloud();
  if (target.applied.length > 0) {
    console.log(`Cloud migrated: ${target.applied.join(', ')}`);
  }
  const targetTables = await dataTables(target.client);
  const missing = tables.filter((t) => !targetTables.includes(t));
  if (missing.length > 0) {
    fail(`cloud DB lacks tables: ${missing.join(', ')}`);
  }

  console.log('\nClearing cloud tables...');
  // People first: cascades to everything person-scoped (incl. workout_sources,
  // whose delete trigger only allows deletion together with the person/workout).
  await runSql(target.client, 'DELETE FROM people');
  for (const t of [...tables].reverse()) {
    await runSql(target.client, `DELETE FROM ${q(t)}`);
  }

  for (const t of tables) {
    const started = Date.now();
    await copyTable(source.client, target.client, t);
    console.log(`  copied ${t} (${Date.now() - started} ms)`);
  }

  target.sync();
  console.log('\nVerify (local snapshot vs cloud: rows + content hash):');
  let ok = true;
  for (const t of tables) {
    const a = await count(source.client, t);
    const b = await count(target.client, t);
    const targetCols = (await columns(target.client, t)).map((c) =>
      c.toLowerCase(),
    );
    const cols = await columns(source.client, t);
    const lost = cols.filter((c) => !targetCols.includes(c.toLowerCase()));
    if (lost.length > 0) {
      console.log(`  ${t}: columns missing in cloud: ${lost.join(', ')}`);
      ok = false;
    }
    const same =
      a === b &&
      (await fingerprint(source.client, t, cols)) ===
        (await fingerprint(target.client, t, cols));
    ok &&= same;
    console.log(
      `  ${t.padEnd(28)} ${String(a).padStart(6)} ${String(b).padStart(6)} ${same ? 'OK' : 'MISMATCH'}`,
    );
  }
  const fts = await count(target.client, 'exercises_fts');
  const ex = await count(target.client, 'exercises');
  console.log(
    `  exercises_fts (search index) ${fts} / ${ex} exercises ${fts === ex ? 'OK' : 'MISMATCH'}`,
  );
  ok &&= fts === ex;

  source.client.close();
  target.client.close();
  cleanup();
  if (!ok) {
    fail('cloud data differs from the local snapshot');
  }
  console.log('\nAll tables match (row counts and content).');
};

switch (command) {
  case 'status': {
    const { client } = await openCloud();
    await printCounts('Cloud DB:', client);
    client.close();
    break;
  }
  case 'migrate': {
    const { client, applied } = await openCloud();
    console.log(
      applied.length > 0
        ? `Applied migrations: ${applied.join(', ')}`
        : 'Cloud DB schema is up to date.',
    );
    await printCounts('Cloud DB:', client);
    client.close();
    break;
  }
  case 'copy-local':
    await copyLocal();
    break;
  default:
    fail('usage: npm run db:cloud -- status | migrate | copy-local [--yes]');
}
