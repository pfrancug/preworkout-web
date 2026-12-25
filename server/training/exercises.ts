/**
 * SQL for the exercise library. Rows with user_id NULL are the shared library;
 * others are one account's custom exercises, visible only to that account.
 */
import type {
  IExercise,
  IExerciseInput,
  IExerciseSync,
} from '../../shared/training.ts';
import type { Executor } from '../sql.ts';

import { randomUUID } from 'node:crypto';

import { normalizeExerciseName } from '../../shared/exerciseNames.ts';
import { normalizeExerciseTokens } from '../../shared/exerciseTokens.ts';
import { queryAll, queryOne, runSql } from '../sql.ts';
import { bool, now, parseList } from './util.ts';

// Exercise library

interface ExerciseRow {
  id: string;
  name: string;
  aliases: string;
  modality: IExercise['modality'];
  category: IExercise['category'];
  muscles: string;
  muscles_primary: string;
  equipment: string;
  family: string | null;
  difficulty: IExercise['difficulty'];
  measurement: IExercise['measurement'];
  description: string;
  variants: string;
  prev_exercise_id: string | null;
  next_exercise_id: string | null;
  source: string;
  source_license: string | null;
  source_url: string | null;
  links: string;
  is_custom: number;
  archived: number;
  updated_at: string;
  deleted_at: string | null;
}

const toExercise = (r: ExerciseRow): IExercise => ({
  id: r.id,
  name: r.name,
  aliases: parseList(r.aliases),
  modality: r.modality,
  category: r.category,
  muscles: parseList(r.muscles),
  musclesPrimary: parseList(r.muscles_primary),
  equipment: parseList(r.equipment),
  family: r.family,
  difficulty: r.difficulty,
  measurement: r.measurement,
  description: r.description,
  variants: parseList(r.variants),
  prevExerciseId: r.prev_exercise_id,
  nextExerciseId: r.next_exercise_id,
  source: r.source,
  sourceLicense: r.source_license,
  sourceUrl: r.source_url,
  links: parseList(r.links),
  isCustom: r.is_custom === 1,
  archived: r.archived === 1,
  updatedAt: r.updated_at,
  deletedAt: r.deleted_at,
});

/** SQL condition: the row is visible to the account bound as the next `?`. */
const VISIBLE = '(user_id IS NULL OR user_id = ?)';

export const listExercises = async (
  client: Executor,
  userId: string,
): Promise<IExercise[]> =>
  (
    await queryAll<ExerciseRow>(
      client,
      `SELECT * FROM exercises WHERE deleted_at IS NULL AND ${VISIBLE}
         ORDER BY name COLLATE NOCASE`,
      [userId],
    )
  ).map(toExercise);

/** Automatic library version: max(updated_at) + row count (includes soft-deleted). */
export const libraryVersion = async (
  client: Executor,
  userId: string,
): Promise<{ etag: string; updatedAt: string; count: number }> => {
  const row = (await queryOne<{
    count: number | bigint;
    updatedAt: string | null;
  }>(
    client,
    `SELECT COUNT(*) AS count, MAX(updated_at) AS updatedAt FROM exercises
       WHERE ${VISIBLE}`,
    [userId],
  ))!;
  const count = Number(row.count) || 0;
  const updatedAt = row.updatedAt ?? '';
  const etag = `"${updatedAt}:${count}"`;

  return { etag, updatedAt, count };
};

const etagMatches = (given: string | undefined, etag: string): boolean => {
  if (!given) {
    return false;
  }

  return given
    .split(',')
    .map((part) => part.trim())
    .includes(etag);
};

/** 304-style no-op or the rows changed since `since` (inclusive). */
export const syncExercises = async (
  client: Executor,
  userId: string,
  since: string | undefined,
  ifNoneMatch: string | undefined,
): Promise<IExerciseSync | 'not-modified'> => {
  const version = await libraryVersion(client, userId);
  if (etagMatches(ifNoneMatch, version.etag)) {
    return 'not-modified';
  }
  if (!since) {
    return {
      ...version,
      changed: await listExercises(client, userId),
      deleted: [],
    };
  }
  const rows = await queryAll<ExerciseRow>(
    client,
    `SELECT * FROM exercises WHERE updated_at >= ? AND ${VISIBLE}
       ORDER BY updated_at, id`,
    [since, userId],
  );
  const changed: IExercise[] = [];
  const deleted: string[] = [];
  for (const row of rows) {
    if (row.deleted_at) {
      deleted.push(row.id);
    } else {
      changed.push(toExercise(row));
    }
  }

  return { ...version, changed, deleted };
};

export const getExercise = async (
  client: Executor,
  id: string,
  userId: string,
): Promise<IExercise | null> => {
  const row = await queryOne<ExerciseRow>(
    client,
    `SELECT * FROM exercises WHERE id = ? AND ${VISIBLE}`,
    [id, userId],
  );

  return row ? toExercise(row) : null;
};

/** Ids of `exerciseIds` visible to the account (shared library or its own). */
export const visibleExerciseIds = async (
  client: Executor,
  userId: string,
  exerciseIds: string[],
): Promise<Set<string>> => {
  const visible = new Set<string>();
  for (const id of exerciseIds) {
    if (
      await queryOne(
        client,
        `SELECT 1 FROM exercises WHERE id = ? AND ${VISIBLE}`,
        [id, userId],
      )
    ) {
      visible.add(id);
    }
  }

  return visible;
};

/** Ids from `ids` that are not in the account's exercise library. */
export const missingExerciseIds = async (
  client: Executor,
  userId: string,
  ids: string[],
): Promise<string[]> => {
  const visible = await visibleExerciseIds(client, userId, [...new Set(ids)]);

  return [...new Set(ids)].filter((id) => !visible.has(id));
};

/** Own custom exercise, or a shared one when the account is the admin (owner). */
export const canEditExercise = async (
  client: Executor,
  id: string,
  userId: string,
): Promise<boolean> => {
  const row = await queryOne<{ user_id: string | null }>(
    client,
    'SELECT user_id FROM exercises WHERE id = ?',
    [id],
  );
  if (!row) {
    return false;
  }
  if (row.user_id) {
    return row.user_id === userId;
  }

  return (
    (
      await queryOne<{ is_admin: number }>(
        client,
        'SELECT is_admin FROM users WHERE id = ?',
        [userId],
      )
    )?.is_admin === 1
  );
};

const exerciseParams = (input: IExerciseInput) => {
  const tokens = normalizeExerciseTokens({
    muscles: input.muscles,
    musclesPrimary: input.musclesPrimary ?? [],
    equipment: input.equipment,
  });

  return {
    name: input.name,
    modality: input.modality,
    category: input.category,
    muscles: JSON.stringify(tokens.muscles),
    musclesPrimary: JSON.stringify(tokens.musclesPrimary),
    equipment: JSON.stringify(tokens.equipment),
    family: input.family,
    difficulty: input.difficulty,
    measurement: input.measurement,
    description: input.description,
    variants: JSON.stringify(input.variants),
    prev: input.prevExerciseId,
    next: input.nextExerciseId,
    archived: bool(input.archived),
  };
};

/**
 * Looks up a client-chosen exercise id: the account's own exercise (also a
 * soft-deleted one, so a replayed create never brings it back), 'taken' when
 * the id belongs to someone else or the shared library, null when free.
 */
export const findByClientId = async (
  client: Executor,
  userId: string,
  id: string,
): Promise<IExercise | 'taken' | null> => {
  const row = await queryOne<ExerciseRow & { user_id: string | null }>(
    client,
    'SELECT * FROM exercises WHERE id = ?',
    [id],
  );
  if (!row) {
    return null;
  }

  return row.user_id === userId ? toExercise(row) : 'taken';
};

/**
 * Creates a custom exercise. With `clientId` it never overwrites an existing
 * row: a concurrent replay gets the stored exercise, another account's id
 * gives 'taken'.
 */
export const createExercise = async (
  client: Executor,
  userId: string,
  input: IExerciseInput,
  clientId?: string | null,
): Promise<IExercise | 'taken'> => {
  const id = clientId ?? `custom-${randomUUID()}`;
  await runSql(
    client,
    `INSERT INTO exercises (id, name, modality, category, muscles, muscles_primary, equipment, family,
       difficulty, measurement, description, variants, prev_exercise_id, next_exercise_id,
       archived, source, is_custom, user_id)
     VALUES (@id, @name, @modality, @category, @muscles, @musclesPrimary, @equipment, @family, @difficulty,
       @measurement, @description, @variants, @prev, @next, @archived, 'custom', 1, @userId)
     ON CONFLICT(id) DO NOTHING`,
    { id, userId, ...exerciseParams(input) },
  );

  return (await findByClientId(client, userId, id)) ?? 'taken';
};

/** Null when missing or not editable by this account. */
export const updateExercise = async (
  client: Executor,
  id: string,
  userId: string,
  input: IExerciseInput,
): Promise<IExercise | null> => {
  if (!(await canEditExercise(client, id, userId))) {
    return null;
  }
  const result = await runSql(
    client,
    `UPDATE exercises SET name = @name, modality = @modality, category = @category,
         muscles = @muscles, muscles_primary = @musclesPrimary, equipment = @equipment, family = @family,
         difficulty = @difficulty, measurement = @measurement, description = @description,
         variants = @variants, prev_exercise_id = @prev, next_exercise_id = @next,
         archived = @archived, updated_at = @now
       WHERE id = @id`,
    { id, now: now(), ...exerciseParams(input) },
  );

  return result.changes ? await getExercise(client, id, userId) : null;
};

export type DeleteExerciseResult = 'ok' | 'not_found' | 'not_custom' | 'in_use';

/** Only unused custom exercises can be deleted; others can be archived. */
export const deleteExercise = async (
  client: Executor,
  id: string,
  userId: string,
): Promise<DeleteExerciseResult> => {
  const exercise = await getExercise(client, id, userId);
  if (!exercise) {
    return 'not_found';
  }
  if (!exercise.isCustom) {
    return 'not_custom';
  }
  if (!(await canEditExercise(client, id, userId))) {
    return 'not_found';
  }
  const used =
    (await queryOne(
      client,
      'SELECT 1 FROM plan_exercises WHERE exercise_id = ?',
      [id],
    )) ||
    (await queryOne(
      client,
      'SELECT 1 FROM workout_exercises WHERE exercise_id = ?',
      [id],
    ));
  if (used) {
    return 'in_use';
  }
  const at = now();
  await runSql(
    client,
    'UPDATE exercises SET deleted_at = ?, updated_at = ? WHERE id = ?',
    [at, at, id],
  );

  return 'ok';
};

// Aliases

/** Visible exercise that already uses this name or alias (normalized), other than `exceptId`. */
export const findNameOwner = async (
  client: Executor,
  userId: string,
  name: string,
  exceptId?: string,
): Promise<{ id: string; name: string; asAlias: boolean } | null> => {
  const key = normalizeExerciseName(name);
  if (!key) {
    return null;
  }
  const rows = await queryAll<Pick<ExerciseRow, 'id' | 'name' | 'aliases'>>(
    client,
    `SELECT id, name, aliases FROM exercises WHERE deleted_at IS NULL AND ${VISIBLE}`,
    [userId],
  );
  for (const r of rows) {
    if (r.id === exceptId) {
      continue;
    }
    if (normalizeExerciseName(r.name) === key) {
      return { id: r.id, name: r.name, asAlias: false };
    }
    if (parseList(r.aliases).some((a) => normalizeExerciseName(a) === key)) {
      return { id: r.id, name: r.name, asAlias: true };
    }
  }

  return null;
};

export type SetAliasesResult =
  | { ok: true; exercise: IExercise }
  | {
      ok: false;
      status: 400 | 404 | 409;
      error: string;
      alias?: string;
      exercise?: string;
    };

/**
 * Replace the aliases of an exercise. Rejected: empty / duplicate aliases
 * (normalized), the exercise's own name, and names / aliases of other exercises.
 */
export const setExerciseAliases = async (
  client: Executor,
  id: string,
  userId: string,
  aliases: string[],
): Promise<SetAliasesResult> => {
  const exercise = await getExercise(client, id, userId);
  if (!exercise || !(await canEditExercise(client, id, userId))) {
    return { ok: false, status: 404, error: 'Exercise not found' };
  }
  const clean = aliases.map((a) => a.replace(/\s+/g, ' ').trim());
  const own = normalizeExerciseName(exercise.name);
  const seen = new Set<string>();
  for (const alias of clean) {
    const key = normalizeExerciseName(alias);
    if (seen.has(key)) {
      return { ok: false, status: 400, error: 'Duplicate alias', alias };
    }
    seen.add(key);
    // Aliases already on the exercise (seeded ones may differ only in punctuation) stay
    if (exercise.aliases.includes(alias)) {
      continue;
    }
    if (!key) {
      return {
        ok: false,
        status: 400,
        error: 'Alias needs letters or digits',
        alias,
      };
    }
    if (key === own) {
      return {
        ok: false,
        status: 400,
        error: 'Alias equals the exercise name',
        alias,
      };
    }
    const owner = await findNameOwner(client, userId, alias, id);
    if (owner) {
      return {
        ok: false,
        status: 409,
        error: `"${alias}" is already ${owner.asAlias ? 'an alias of' : 'the name of'} ${owner.name}`,
        alias,
        exercise: owner.name,
      };
    }
  }
  await runSql(
    client,
    'UPDATE exercises SET aliases = ?, updated_at = ? WHERE id = ?',
    [JSON.stringify(clean), now(), id],
  );

  return {
    ok: true,
    exercise: (await getExercise(client, id, userId)) as IExercise,
  };
};

// Hidden exercises (per account)

/** Ids the account hid, newest first. Only exercises it can still see. */
export const listHiddenExerciseIds = async (
  client: Executor,
  userId: string,
): Promise<string[]> =>
  (
    await queryAll<{ id: string }>(
      client,
      `SELECT h.exercise_id AS id FROM user_hidden_exercises h
         JOIN exercises e ON e.id = h.exercise_id
         WHERE h.user_id = ? AND e.deleted_at IS NULL
         ORDER BY h.created_at DESC, h.exercise_id`,
      [userId],
    )
  ).map((r) => r.id);

/** False when the exercise is unknown or not visible to the account. */
export const setExerciseHidden = async (
  client: Executor,
  id: string,
  userId: string,
  hidden: boolean,
): Promise<boolean> => {
  if (!(await getExercise(client, id, userId))) {
    return false;
  }
  if (hidden) {
    await runSql(
      client,
      'INSERT OR IGNORE INTO user_hidden_exercises (user_id, exercise_id) VALUES (?, ?)',
      [userId, id],
    );
  } else {
    await runSql(
      client,
      'DELETE FROM user_hidden_exercises WHERE user_id = ? AND exercise_id = ?',
      [userId, id],
    );
  }

  return true;
};
