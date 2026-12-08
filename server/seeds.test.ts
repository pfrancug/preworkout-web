import type { Client } from '@libsql/client';

import { createClient } from '@libsql/client';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { migrate, openDatabase } from './db.ts';
import {
  EXERCISE_LIBRARY_SEED_FILES,
  isExerciseLibrarySeeded,
  seedExerciseLibrary,
} from './seeds.ts';

const rootDir = fileURLToPath(new URL('..', import.meta.url));
const realMigrationsDir = join(rootDir, 'db', 'migrations');
const realSeedsDir = join(rootDir, 'db', 'seeds');
const SEED_MIGRATIONS = new Set([
  '003_seed_exercises.sql',
  '009_seed_gym_exercises.sql',
]);

let databases: Client[] = [];
let fixtureDirs: string[] = [];
let savedEnv: Record<string, string | undefined> = {};

const ENV_KEYS = [
  'MIGRATIONS_DIR',
  'SEEDS_DIR',
  'DATABASE_URL',
  'DATABASE_TOKEN',
  'DATABASE_EMBEDDED_REPLICA',
] as const;

const openMemory = (): Client => {
  const client = createClient({ url: ':memory:' });
  databases.push(client);

  return client;
};

/** Real migrations minus the two seed-INSERT files (017 schema stays). */
const useMigrationsWithoutSeedInserts = (): void => {
  const dir = mkdtempSync(join(tmpdir(), 'preworkout-migrations-noseed-'));
  fixtureDirs.push(dir);
  for (const file of readdirSync(realMigrationsDir)) {
    if (file.endsWith('.sql') && !SEED_MIGRATIONS.has(file)) {
      copyFileSync(join(realMigrationsDir, file), join(dir, file));
    }
  }
  process.env.MIGRATIONS_DIR = dir;
};

const countRows = async (client: Client, table: string): Promise<number> =>
  Number(
    (await client.execute(`SELECT COUNT(*) AS n FROM ${table}`)).rows[0].n,
  );

/**
 * Windows keeps a just-closed libsql file locked for a moment; retry
 * briefly, then leave the temp dir to the OS sweeper (same pattern as
 * repository.test.ts).
 */
const removeDir = async (dir: string): Promise<void> => {
  for (let attempt = 0; attempt < 20; attempt++) {
    try {
      rmSync(dir, { force: true, recursive: true });

      return;
    } catch {
      await new Promise((resolve) => {
        setTimeout(resolve, 50);
      });
    }
  }
};

/** Content hash of the exercise library, timestamps excluded. */
const libraryHash = async (client: Client): Promise<string> => {
  const info = await client.execute('PRAGMA table_info(exercises)');
  const cols = info.rows
    .map((row) => String(row.name))
    .filter((name) => name !== 'created_at' && name !== 'updated_at');
  const list = cols.map((c) => `"${c}"`).join(', ');
  const result = await client.execute(
    `SELECT ${list} FROM exercises ORDER BY id`,
  );
  const rows = result.rows.map((row) => result.columns.map((col) => row[col]));

  return createHash('sha256').update(JSON.stringify(rows)).digest('hex');
};

beforeEach(() => {
  databases = [];
  fixtureDirs = [];
  savedEnv = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));
  delete process.env.DATABASE_URL;
  delete process.env.DATABASE_TOKEN;
  delete process.env.DATABASE_EMBEDDED_REPLICA;
  process.env.SEEDS_DIR = realSeedsDir;
});

afterEach(async () => {
  for (const client of databases) {
    client.close();
  }
  for (const dir of fixtureDirs) {
    await removeDir(dir);
  }
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = savedEnv[key];
    }
  }
});

describe('exercise library seeds (in-memory / file DB only)', () => {
  test('migrate without seed INSERTs + db/seeds equals migrate-all (old path)', async () => {
    process.env.MIGRATIONS_DIR = realMigrationsDir;
    const oldPath = openMemory();
    await migrate(oldPath);

    useMigrationsWithoutSeedInserts();
    const freshPath = openMemory();
    await migrate(freshPath);
    expect(await countRows(freshPath, 'exercises')).toBe(0);
    expect(await seedExerciseLibrary(freshPath)).toBe(true);

    const freshCount = await countRows(freshPath, 'exercises');
    // 254 calisthenics (003) + 858 gym (009) rows, deduped by the gym
    // seed's name guard as in the historical migrations.
    expect(freshCount).toBe(1112);
    expect(freshCount).toBe(await countRows(oldPath, 'exercises'));
    expect(await libraryHash(freshPath)).toBe(await libraryHash(oldPath));
    expect(await countRows(freshPath, 'exercises_fts')).toBe(freshCount);

    // Seeded databases skip seeding: user edits survive a re-run.
    await freshPath.execute({
      sql: 'UPDATE exercises SET description = ? WHERE id = ?',
      args: ['user edit', 'wall-push-up'],
    });
    expect(await isExerciseLibrarySeeded(freshPath)).toBe(true);
    expect(await seedExerciseLibrary(freshPath)).toBe(false);
    const edited = await freshPath.execute(
      "SELECT description FROM exercises WHERE id = 'wall-push-up'",
    );
    expect(String(edited.rows[0].description)).toBe('user edit');
  }, 120_000);

  test('seed SQL files are idempotent when applied twice directly', async () => {
    const client = openMemory();
    await client.executeMultiple(`CREATE TABLE exercises (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      aliases TEXT NOT NULL DEFAULT '[]',
      modality TEXT NOT NULL DEFAULT 'calisthenics',
      category TEXT NOT NULL,
      muscles TEXT NOT NULL DEFAULT '[]',
      equipment TEXT NOT NULL DEFAULT '[]',
      family TEXT,
      difficulty TEXT,
      measurement TEXT NOT NULL DEFAULT 'reps',
      description TEXT NOT NULL DEFAULT '',
      variants TEXT NOT NULL DEFAULT '[]',
      prev_exercise_id TEXT REFERENCES exercises (id) ON DELETE SET NULL,
      next_exercise_id TEXT REFERENCES exercises (id) ON DELETE SET NULL,
      source TEXT NOT NULL DEFAULT 'custom',
      source_license TEXT,
      source_url TEXT,
      links TEXT NOT NULL DEFAULT '[]',
      muscles_primary TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    )`);
    const sql = EXERCISE_LIBRARY_SEED_FILES.map((file) =>
      readFileSync(join(realSeedsDir, file), 'utf8'),
    );

    for (const chunk of sql) {
      await client.executeMultiple(chunk);
    }
    const firstCount = await countRows(client, 'exercises');
    expect(firstCount).toBeGreaterThan(1000);
    const firstHash = await libraryHash(client);

    // Drop the timestamp columns from the comparison by re-hashing: a
    // second apply must change no row content at all.
    for (const chunk of sql) {
      await client.executeMultiple(chunk);
    }
    expect(await countRows(client, 'exercises')).toBe(firstCount);
    expect(await libraryHash(client)).toBe(firstHash);

    const row = await client.execute(
      "SELECT aliases, muscles_primary FROM exercises WHERE id = 'inverted-row'",
    );
    expect(String(row.rows[0].aliases)).toContain('Australian Pull-Up');
    expect(String(row.rows[0].muscles_primary)).not.toBe('[]');
  }, 120_000);

  test('openDatabase seeds a fresh file DB once (first boot), then skips', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'preworkout-seed-boot-'));
    fixtureDirs.push(dir);
    const dbPath = join(dir, 'fresh.db');
    useMigrationsWithoutSeedInserts();
    process.env.DATABASE_URL = `file:${dbPath}`;

    const first = await openDatabase();
    databases.push(first.client);
    expect(first.seededLibrary).toBe(true);
    const count = await countRows(first.client, 'exercises');
    expect(count).toBeGreaterThan(1000);
    first.client.close();

    const second = await openDatabase();
    databases.push(second.client);
    expect(second.seededLibrary).toBe(false);
    expect(second.applied).toEqual([]);
    expect(await countRows(second.client, 'exercises')).toBe(count);
    second.client.close();
  }, 120_000);

  test('missing seed files degrade to a warning and false (never throw)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'preworkout-seeds-missing-'));
    fixtureDirs.push(dir);
    process.env.SEEDS_DIR = dir;

    const client = openMemory();
    await client.executeMultiple(
      'CREATE TABLE exercises (id TEXT PRIMARY KEY, source TEXT NOT NULL)',
    );

    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    let message = '';
    try {
      await expect(seedExerciseLibrary(client)).resolves.toBe(false);
      expect(warn).toHaveBeenCalledTimes(1);
      message = String(warn.mock.calls[0]?.[0]);
    } finally {
      warn.mockRestore();
    }
    expect(message).toContain('seed files missing');
    expect(message).toContain('exercises_calisthenics.sql');
    expect(await countRows(client, 'exercises')).toBe(0);
  });

  test('empty MIGRATIONS_DIR (backup scripts) applies no seeding', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'preworkout-seed-empty-'));
    fixtureDirs.push(dir);
    process.env.MIGRATIONS_DIR = dir;
    process.env.DATABASE_URL = `file:${join(dir, 'empty.db')}`;

    const opened = await openDatabase();
    databases.push(opened.client);
    expect(opened.applied).toEqual([]);
    expect(opened.seededLibrary).toBe(false);
    const tables = await opened.client.execute(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'exercises'",
    );
    expect(tables.rows).toHaveLength(0);
    opened.client.close();
  });
});
