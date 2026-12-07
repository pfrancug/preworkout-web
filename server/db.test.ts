import type { DB } from './db.ts';

import Database from 'libsql';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';

import { migrate, migrationChecksum } from './db.ts';

interface IMigrationRow {
  name: string;
  applied_at: string;
  checksum: string | null;
}

interface ITableInfoRow {
  name: string;
  notnull: number;
  pk: number;
}

const sha256 = (content: string): string =>
  createHash('sha256').update(content, 'utf8').digest('hex');

const TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

let databases: DB[] = [];
let fixtureDirs: string[] = [];
let originalMigrationsDir: string | undefined;

const openMemory = (): DB => {
  const db = new Database(':memory:') as unknown as DB;
  databases.push(db);

  return db;
};

const useMigrations = (files: Record<string, string>): void => {
  const dir = mkdtempSync(join(tmpdir(), 'preworkout-migrations-'));
  fixtureDirs.push(dir);
  for (const [name, content] of Object.entries(files)) {
    writeFileSync(join(dir, name), content, 'utf8');
  }
  process.env.MIGRATIONS_DIR = dir;
};

const migrationRows = (db: DB): IMigrationRow[] =>
  (
    db.prepare('SELECT * FROM schema_migrations ORDER BY name').all() as Record<
      string,
      unknown
    >[]
  ).map((row) => ({
    name: String(row.name),
    applied_at: String(row.applied_at),
    checksum: typeof row.checksum === 'string' ? row.checksum : null,
  }));

const tableInfo = (db: DB): Map<string, ITableInfoRow> =>
  new Map(
    (
      db
        .prepare('PRAGMA table_info(schema_migrations)')
        .all() as ITableInfoRow[]
    ).map((row) => [row.name, row]),
  );

const hasTable = (db: DB, name: string): boolean =>
  (
    db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?",
      )
      .all(name) as { name: string }[]
  ).length > 0;

beforeEach(() => {
  databases = [];
  fixtureDirs = [];
  originalMigrationsDir = process.env.MIGRATIONS_DIR;
});

afterEach(() => {
  for (const db of databases) {
    db.close();
  }
  for (const dir of fixtureDirs) {
    rmSync(dir, { force: true, recursive: true });
  }
  if (originalMigrationsDir === undefined) {
    delete process.env.MIGRATIONS_DIR;
  } else {
    process.env.MIGRATIONS_DIR = originalMigrationsDir;
  }
});

describe('migrationChecksum', () => {
  test('matches the known sha256 vectors', () => {
    expect(migrationChecksum(Buffer.from('abc', 'utf8'))).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    expect(migrationChecksum(Buffer.alloc(0))).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    );
  });
});

describe('migrate (in-memory libsql only)', () => {
  test('needs no DATABASE_URL: the test setup scrubs production connection vars', () => {
    expect(process.env.DATABASE_URL).toBeUndefined();
    expect(process.env.DATABASE_TOKEN).toBeUndefined();
    expect(process.env.DATABASE_EMBEDDED_REPLICA).toBeUndefined();
  });

  test('applies pending files in name order and records sha256 checksums', () => {
    const first = 'CREATE TABLE first_table (id TEXT PRIMARY KEY);';
    const second = 'CREATE TABLE second_table (id TEXT PRIMARY KEY);';
    const addChecksum =
      'ALTER TABLE schema_migrations ADD COLUMN checksum TEXT;';
    // Written in reverse order on purpose: file name order must win.
    useMigrations({
      '002_second.sql': second,
      '003_add_checksum.sql': addChecksum,
      '001_first.sql': first,
    });
    const db = openMemory();

    expect(migrate(db)).toEqual([
      '001_first.sql',
      '002_second.sql',
      '003_add_checksum.sql',
    ]);
    expect(hasTable(db, 'first_table')).toBe(true);
    expect(hasTable(db, 'second_table')).toBe(true);

    const rows = migrationRows(db);
    expect(rows.map((row) => row.name)).toEqual([
      '001_first.sql',
      '002_second.sql',
      '003_add_checksum.sql',
    ]);
    // Rows recorded before the column existed are backfilled at the end.
    expect(rows[0].checksum).toBe(sha256(first));
    expect(rows[1].checksum).toBe(sha256(second));
    expect(rows[2].checksum).toBe(sha256(addChecksum));
    for (const row of rows) {
      expect(row.applied_at).toMatch(TIMESTAMP);
    }
  });

  test('is idempotent: a second run applies and records nothing new', () => {
    useMigrations({
      '001_first.sql': 'CREATE TABLE first_table (id TEXT);',
      '002_add_checksum.sql':
        'ALTER TABLE schema_migrations ADD COLUMN checksum TEXT;',
    });
    const db = openMemory();
    migrate(db);
    const before = migrationRows(db);

    expect(migrate(db)).toEqual([]);
    expect(migrationRows(db)).toEqual(before);
  });

  test('backfills a NULL checksum without re-applying the migration', () => {
    const contents = 'CREATE TABLE marker_table (id TEXT);';
    useMigrations({ '001_first.sql': contents });
    const db = openMemory();
    db.exec(`CREATE TABLE schema_migrations (
      name TEXT NOT NULL PRIMARY KEY,
      applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
      checksum TEXT
    )`);
    db.prepare(
      'INSERT INTO schema_migrations (name, applied_at, checksum) VALUES (?, ?, NULL)',
    ).run('001_first.sql', '2020-01-01T00:00:00.000Z');

    expect(migrate(db)).toEqual([]);

    const rows = migrationRows(db);
    expect(rows).toHaveLength(1);
    expect(rows[0].checksum).toBe(sha256(contents));
    expect(rows[0].applied_at).toBe('2020-01-01T00:00:00.000Z');
    // The skipped migration body must not have run.
    expect(hasTable(db, 'marker_table')).toBe(false);
  });

  test('rolls back a failing migration and records nothing for it', () => {
    useMigrations({
      '001_good.sql': 'CREATE TABLE good_table (id TEXT);',
      '002_bad.sql':
        'CREATE TABLE partial_table (id TEXT); INSERT INTO missing_table VALUES (1);',
    });
    const db = openMemory();

    expect(() => migrate(db)).toThrow(/missing_table/);
    expect(hasTable(db, 'good_table')).toBe(true);
    expect(hasTable(db, 'partial_table')).toBe(false);
    expect(migrationRows(db).map((row) => row.name)).toEqual(['001_good.sql']);
  });

  test('repairs the legacy schema_migrations shape (real 028 migration)', () => {
    const repair = readFileSync(
      fileURLToPath(
        new URL(
          '../db/migrations/028_repair_schema_migrations.sql',
          import.meta.url,
        ),
      ),
      'utf8',
    );
    const firstContents = 'CREATE TABLE marker_init (id TEXT);';
    useMigrations({
      '001_init.sql': firstContents,
      '028_repair_schema_migrations.sql': repair,
    });
    const db = openMemory();
    // Pre-028 keyless shape: no PRIMARY KEY, nullable applied_at, no checksum.
    db.exec('CREATE TABLE schema_migrations (name TEXT, applied_at TEXT)');
    db.exec(`INSERT INTO schema_migrations (name, applied_at) VALUES
      ('001_init.sql', NULL),
      ('001_init.sql', '2020-01-01T00:00:00.000Z'),
      (NULL, '2020-01-01T00:00:00.000Z'),
      ('999_missing.sql', NULL)`);

    expect(migrate(db)).toEqual(['028_repair_schema_migrations.sql']);

    const info = tableInfo(db);
    expect(info.get('name')).toMatchObject({ notnull: 1, pk: 1 });
    expect(info.get('applied_at')).toMatchObject({ notnull: 1, pk: 0 });
    expect(info.get('checksum')).toMatchObject({ notnull: 0, pk: 0 });
    expect(() =>
      db.prepare('INSERT INTO schema_migrations (name) VALUES (NULL)').run(),
    ).toThrow();

    const rows = migrationRows(db);
    // First row per name wins, NULL name dropped, no duplicate 001.
    expect(rows.map((row) => row.name)).toEqual([
      '001_init.sql',
      '028_repair_schema_migrations.sql',
      '999_missing.sql',
    ]);
    const first = rows[0];
    // NULL applied_at replaced with a real timestamp, not the duplicate's.
    expect(first.applied_at).toMatch(TIMESTAMP);
    expect(first.applied_at).not.toBe('2020-01-01T00:00:00.000Z');
    // Backfilled from the repo file; a row without a file keeps NULL.
    expect(first.checksum).toBe(sha256(firstContents));
    expect(rows[1].checksum).toBe(sha256(repair));
    expect(rows[2].checksum).toBeNull();
    expect(rows[2].applied_at).toMatch(TIMESTAMP);
  });
});
