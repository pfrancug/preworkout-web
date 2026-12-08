import type { Executor } from './sql.ts';
import type { Client } from '@libsql/client';

import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { projectRoot } from './env.ts';
import { seedExerciseLibrary } from './seeds.ts';
import { queryAll, runSql } from './sql.ts';

const migrationsDir = (): string =>
  process.env.MIGRATIONS_DIR?.trim() ||
  resolve(projectRoot, 'db', 'migrations');

export const migrationChecksum = (bytes: Buffer): string =>
  createHash('sha256').update(bytes).digest('hex');

const hasChecksumColumn = async (exec: Executor): Promise<boolean> =>
  (
    await queryAll<{ name: string }>(
      exec,
      'PRAGMA table_info(schema_migrations)',
    )
  ).some((row) => row.name === 'checksum');

/**
 * Apply pending `db/migrations/*.sql` files in name order, each in a transaction.
 * Every applied migration records the sha256 of its file in the nullable
 * `checksum` column (added by migration 028; rows applied before that stay
 * NULL until the backfill below fills them from the repo files). The column
 * may not exist yet on databases that predate 028, so recording checks for it
 * per migration — 028 itself adds the column during its own transaction.
 */
export const migrate = async (client: Client): Promise<string[]> => {
  await client.execute(`CREATE TABLE IF NOT EXISTS schema_migrations (
    name TEXT PRIMARY KEY,
    applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  )`);

  const applied = new Set(
    (
      await queryAll<{ name: string }>(
        client,
        'SELECT name FROM schema_migrations',
      )
    ).map((row) => row.name),
  );

  const dir = migrationsDir();
  const files = readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const recordMigration = async (
    exec: Executor,
    file: string,
    checksum: string,
  ): Promise<void> => {
    if (await hasChecksumColumn(exec)) {
      await runSql(
        exec,
        'INSERT INTO schema_migrations (name, checksum) VALUES (?, ?)',
        [file, checksum],
      );
    } else {
      await runSql(exec, 'INSERT INTO schema_migrations (name) VALUES (?)', [
        file,
      ]);
    }
  };

  const newlyApplied: string[] = [];

  for (const file of files) {
    if (applied.has(file)) {
      continue;
    }
    const bytes = readFileSync(resolve(dir, file));
    const checksum = migrationChecksum(bytes);
    const tx = await client.transaction('write');
    try {
      await tx.executeMultiple(bytes.toString('utf-8'));
      await recordMigration(tx, file, checksum);
      await tx.commit();
    } catch (error) {
      await tx.rollback().catch(() => undefined);
      throw error;
    } finally {
      tx.close();
    }
    newlyApplied.push(file);
  }

  // Backfill NULL checksums (migrations applied before checksum recording
  // existed) from the repo files; idempotent and a no-op in backup snapshots
  // (empty migrations dir). Rows without a repo file keep NULL.
  if (await hasChecksumColumn(client)) {
    const missing = await queryAll<{ name: string }>(
      client,
      'SELECT name FROM schema_migrations WHERE checksum IS NULL ORDER BY name',
    );
    for (const row of missing) {
      if (files.includes(row.name)) {
        await runSql(
          client,
          'UPDATE schema_migrations SET checksum = ? WHERE name = ? AND checksum IS NULL',
          [migrationChecksum(readFileSync(resolve(dir, row.name))), row.name],
        );
      }
    }

    // Warn (never fail, never rewrite) when an already-applied migration's
    // stored checksum differs from the repo file: the migration body on
    // disk no longer matches what was applied. NULL rows were backfilled
    // above, so only genuine mismatches remain here.
    const stored = await queryAll<{ name: string; checksum: string }>(
      client,
      'SELECT name, checksum FROM schema_migrations WHERE checksum IS NOT NULL ORDER BY name',
    );
    for (const row of stored) {
      if (!files.includes(row.name)) {
        continue;
      }
      const computed = migrationChecksum(readFileSync(resolve(dir, row.name)));
      if (computed !== row.checksum) {
        console.warn(
          `[migrations] checksum mismatch for ${row.name}: stored ${row.checksum} != computed ${computed}; ` +
            'the migration file differs from the applied migration (left unchanged)',
        );
      }
    }
  }

  return newlyApplied;
};

/**
 * True when the configured migrations directory holds at least one `.sql`
 * file. Read-only snapshot scripts (`scripts/backup-data.ts`) point
 * `MIGRATIONS_DIR` at an empty directory so the migration runner applies
 * nothing; first-boot seeding must apply nothing there either.
 */
const migrationsDirHasSqlFiles = (): boolean => {
  try {
    return readdirSync(migrationsDir()).some((f) => f.endsWith('.sql'));
  } catch {
    return false;
  }
};

/**
 * First-boot path: apply pending migrations, then apply the canonical
 * exercise-library seeds (`db/seeds/`) if the library is not seeded yet.
 * On databases migrated by the historical seed migrations (003/009) the
 * seed rows are already present, so seeding detects them and skips without
 * writing — existing databases are untouched. Both steps are idempotent,
 * so retrying the pair after a transient failure is safe.
 */
export const migrateAndSeed = async (
  client: Client,
): Promise<{ applied: string[]; seededLibrary: boolean }> => {
  const applied = await migrate(client);
  const seededLibrary = migrationsDirHasSqlFiles()
    ? await seedExerciseLibrary(client)
    : false;

  return { applied, seededLibrary };
};
