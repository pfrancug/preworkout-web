import type { Client } from '@libsql/client';

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { projectRoot } from './env.ts';
import { queryAll, withWriteTx } from './sql.ts';

/**
 * Canonical exercise-library seeds (`db/seeds/*.sql`), extracted row-for-row
 * from the historical migrations 003/009/012/017. Those migration files are
 * unchanged (production `schema_migrations` checksums must keep verifying)
 * and `migrate()` in `db.ts` still applies them on a normal fresh database,
 * so on that path the library is already seeded when this runs and seeding
 * below is a no-op. This module covers first boots whose migration set did
 * not include the seed INSERTs: applied after `migrate()`, in one write
 * transaction, it reproduces the same library content.
 *
 * Idempotency / preservation:
 * - Detection is by the seed rows themselves (`exercises.source` values the
 *   migrations insert), never by a marker table, so migrated existing
 *   databases are detected as seeded and skipped untouched — a SELECT only.
 * - The SQL files are insert-or-ignore by the same natural keys the
 *   migrations use (`id` primary key for the calisthenics seed,
 *   id + case-insensitive `name` for the gym seed) and the alias/muscle
 *   UPDATEs are self-guarded, so even a forced re-apply never overwrites
 *   rows a user may have edited in the shipped library.
 */
export const EXERCISE_LIBRARY_SEED_FILES = [
  'exercises_calisthenics.sql',
  'exercises_gym.sql',
  'exercises_aliases.sql',
  'exercises_muscles_primary.sql',
] as const;

const SEED_SOURCES = ['martjn', 'rafaeljaime', 'merged', 'free-exercise-db'];

const seedsDir = (): string =>
  process.env.SEEDS_DIR?.trim() || resolve(projectRoot, 'db', 'seeds');

const hasExercisesTable = async (client: Client): Promise<boolean> =>
  (
    await queryAll<{ name: string }>(
      client,
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'exercises'",
    )
  ).length > 0;

/**
 * True when at least one library seed row is present. Custom exercises have
 * `source = 'custom'`, so a database with only user exercises still counts
 * as unseeded; a seeded database whose rows were later archived or edited
 * still counts as seeded and is never re-seeded.
 */
export const isExerciseLibrarySeeded = async (
  client: Client,
): Promise<boolean> => {
  if (!(await hasExercisesTable(client))) {
    return false;
  }
  const placeholders = SEED_SOURCES.map(() => '?').join(', ');
  const rows = await queryAll(
    client,
    `SELECT 1 AS seeded FROM exercises WHERE source IN (${placeholders}) LIMIT 1`,
    SEED_SOURCES,
  );

  return rows.length > 0;
};

/**
 * Apply the canonical seed files in order, in one write transaction.
 * Returns true when seeding actually ran; false when the library was
 * already seeded (existing databases) or no `exercises` table exists yet
 * (nothing to seed into). Callers run this after migrations, so the current
 * schema (including `muscles_primary`) is in place.
 */
export const seedExerciseLibrary = async (client: Client): Promise<boolean> => {
  if (!(await hasExercisesTable(client))) {
    return false;
  }
  if (await isExerciseLibrarySeeded(client)) {
    return false;
  }
  const dir = seedsDir();
  const missing = EXERCISE_LIBRARY_SEED_FILES.filter(
    (file) => !existsSync(resolve(dir, file)),
  );
  if (missing.length > 0) {
    // Cold start must never crash on missing seed files (e.g. a bundle
    // without db/seeds): degrade to an unseeded library with a clear
    // warning. Fresh databases still seed via migrations 003/009 today.
    console.warn(
      `[seeds] exercise library seed files missing in ${dir}: ${missing.join(', ')}; ` +
        'skipping first-boot seeding (set SEEDS_DIR to the db/seeds directory)',
    );

    return false;
  }
  const files = EXERCISE_LIBRARY_SEED_FILES.map((file) => ({
    file,
    sql: readFileSync(resolve(dir, file), 'utf8'),
  }));

  await withWriteTx(client, async (tx) => {
    for (const { sql } of files) {
      await tx.executeMultiple(sql);
    }
  });

  return true;
};
