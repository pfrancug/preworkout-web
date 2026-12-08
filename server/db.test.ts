import type { Client } from '@libsql/client';

import { createClient } from '@libsql/client';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { migrate, migrationChecksum, openDatabase } from './db.ts';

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

let databases: Client[] = [];
let fixtureDirs: string[] = [];
let originalMigrationsDir: string | undefined;

const openMemory = (): Client => {
  const client = createClient({ url: ':memory:' });
  databases.push(client);

  return client;
};

const useMigrations = (files: Record<string, string>): void => {
  const dir = mkdtempSync(join(tmpdir(), 'preworkout-migrations-'));
  fixtureDirs.push(dir);
  for (const [name, content] of Object.entries(files)) {
    writeFileSync(join(dir, name), content, 'utf8');
  }
  process.env.MIGRATIONS_DIR = dir;
};

const migrationRows = async (client: Client): Promise<IMigrationRow[]> => {
  const result = await client.execute(
    'SELECT * FROM schema_migrations ORDER BY name',
  );

  return result.rows.map((row) => ({
    name: String(row.name),
    applied_at: String(row.applied_at),
    checksum: typeof row.checksum === 'string' ? row.checksum : null,
  }));
};

const tableInfo = async (
  client: Client,
): Promise<Map<string, ITableInfoRow>> => {
  const result = await client.execute('PRAGMA table_info(schema_migrations)');

  return new Map(
    (result.rows as unknown as ITableInfoRow[]).map((row) => [row.name, row]),
  );
};

const hasTable = async (client: Client, name: string): Promise<boolean> =>
  (
    await client.execute({
      sql: "SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?",
      args: [name],
    })
  ).rows.length > 0;

beforeEach(() => {
  databases = [];
  fixtureDirs = [];
  originalMigrationsDir = process.env.MIGRATIONS_DIR;
});

afterEach(() => {
  for (const client of databases) {
    client.close();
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

  test('applies pending files in name order and records sha256 checksums', async () => {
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
    const client = openMemory();

    expect(await migrate(client)).toEqual([
      '001_first.sql',
      '002_second.sql',
      '003_add_checksum.sql',
    ]);
    expect(await hasTable(client, 'first_table')).toBe(true);
    expect(await hasTable(client, 'second_table')).toBe(true);

    const rows = await migrationRows(client);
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

  test('is idempotent: a second run applies and records nothing new', async () => {
    useMigrations({
      '001_first.sql': 'CREATE TABLE first_table (id TEXT);',
      '002_add_checksum.sql':
        'ALTER TABLE schema_migrations ADD COLUMN checksum TEXT;',
    });
    const client = openMemory();
    await migrate(client);
    const before = await migrationRows(client);

    expect(await migrate(client)).toEqual([]);
    expect(await migrationRows(client)).toEqual(before);
  });

  test('backfills a NULL checksum without re-applying the migration', async () => {
    const contents = 'CREATE TABLE marker_table (id TEXT);';
    useMigrations({ '001_first.sql': contents });
    const client = openMemory();
    await client.executeMultiple(`CREATE TABLE schema_migrations (
      name TEXT NOT NULL PRIMARY KEY,
      applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
      checksum TEXT
    )`);
    await client.execute({
      sql: 'INSERT INTO schema_migrations (name, applied_at, checksum) VALUES (?, ?, NULL)',
      args: ['001_first.sql', '2020-01-01T00:00:00.000Z'],
    });

    expect(await migrate(client)).toEqual([]);

    const rows = await migrationRows(client);
    expect(rows).toHaveLength(1);
    expect(rows[0].checksum).toBe(sha256(contents));
    expect(rows[0].applied_at).toBe('2020-01-01T00:00:00.000Z');
    // The skipped migration body must not have run.
    expect(await hasTable(client, 'marker_table')).toBe(false);
  });

  test('rolls back a failing migration and records nothing for it', async () => {
    useMigrations({
      '001_good.sql': 'CREATE TABLE good_table (id TEXT);',
      '002_bad.sql':
        'CREATE TABLE partial_table (id TEXT); INSERT INTO missing_table VALUES (1);',
    });
    const client = openMemory();

    await expect(migrate(client)).rejects.toThrow(/missing_table/);
    expect(await hasTable(client, 'good_table')).toBe(true);
    expect(await hasTable(client, 'partial_table')).toBe(false);
    expect((await migrationRows(client)).map((row) => row.name)).toEqual([
      '001_good.sql',
    ]);
  });

  test('warns on stored checksum mismatch without failing or rewriting it', async () => {
    const contents = 'CREATE TABLE first_table (id TEXT);';
    useMigrations({
      '001_first.sql': contents,
      '002_add_checksum.sql':
        'ALTER TABLE schema_migrations ADD COLUMN checksum TEXT;',
    });
    const client = openMemory();
    await migrate(client);

    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      // Matching checksums: no warning.
      expect(await migrate(client)).toEqual([]);
      expect(warn).not.toHaveBeenCalled();

      // Tamper with the stored checksum; the next startup must warn by
      // migration name, apply nothing, and leave the stored value alone.
      await client.execute({
        sql: 'UPDATE schema_migrations SET checksum = ? WHERE name = ?',
        args: ['tampered-checksum', '001_first.sql'],
      });

      expect(await migrate(client)).toEqual([]);
      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0]?.[0])).toContain('001_first.sql');
      expect(String(warn.mock.calls[0]?.[0])).toContain('checksum mismatch');

      const rows = await migrationRows(client);
      expect(rows.find((row) => row.name === '001_first.sql')?.checksum).toBe(
        'tampered-checksum',
      );
    } finally {
      warn.mockRestore();
    }
  });

  test('repairs the legacy schema_migrations shape (real 028 migration)', async () => {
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
    const client = openMemory();
    // Pre-028 keyless shape: no PRIMARY KEY, nullable applied_at, no checksum.
    await client.executeMultiple(
      'CREATE TABLE schema_migrations (name TEXT, applied_at TEXT)',
    );
    await client.executeMultiple(`INSERT INTO schema_migrations (name, applied_at) VALUES
      ('001_init.sql', NULL),
      ('001_init.sql', '2020-01-01T00:00:00.000Z'),
      (NULL, '2020-01-01T00:00:00.000Z'),
      ('999_missing.sql', NULL)`);

    expect(await migrate(client)).toEqual(['028_repair_schema_migrations.sql']);

    const info = await tableInfo(client);
    expect(info.get('name')).toMatchObject({ notnull: 1, pk: 1 });
    expect(info.get('applied_at')).toMatchObject({ notnull: 1, pk: 0 });
    expect(info.get('checksum')).toMatchObject({ notnull: 0, pk: 0 });
    await expect(
      client.execute('INSERT INTO schema_migrations (name) VALUES (NULL)'),
    ).rejects.toThrow();

    const rows = await migrationRows(client);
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

describe('openDatabase(":memory:")', () => {
  test('opens an in-memory database through the local client branch', async () => {
    useMigrations({
      '001_first.sql': 'CREATE TABLE first_table (id TEXT);',
    });
    const savedDatabaseUrl = process.env.DATABASE_URL;
    process.env.DATABASE_URL = ':memory:';
    let opened: Awaited<ReturnType<typeof openDatabase>> | undefined;
    try {
      opened = await openDatabase();
      databases.push(opened.client);

      expect(opened.path).toBe(':memory:');
      expect(opened.applied).toEqual(['001_first.sql']);
      expect(opened.seededLibrary).toBe(false);
      expect(await hasTable(opened.client, 'first_table')).toBe(true);
    } finally {
      opened?.client.close();
      if (savedDatabaseUrl === undefined) {
        delete process.env.DATABASE_URL;
      } else {
        process.env.DATABASE_URL = savedDatabaseUrl;
      }
    }
  });
});
