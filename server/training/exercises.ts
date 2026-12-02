/**
 * SQL for the exercise library. Rows with user_id NULL are the shared library;
 * others are one account's custom exercises, visible only to that account.
 */
import type {
  IExercise,
  IExerciseInput,
  IExerciseSync,
} from '../../shared/training.ts';
import type { DB } from './util.ts';

import { randomUUID } from 'node:crypto';

import { normalizeExerciseName } from '../../shared/exerciseNames.ts';
import { normalizeExerciseTokens } from '../../shared/exerciseTokens.ts';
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

export const listExercises = (db: DB, userId: string): IExercise[] =>
  (
    db
      .prepare(
        `SELECT * FROM exercises WHERE deleted_at IS NULL AND ${VISIBLE}
         ORDER BY name COLLATE NOCASE`,
      )
      .all(userId) as ExerciseRow[]
  ).map(toExercise);

/** Automatic library version: max(updated_at) + row count (includes soft-deleted). */
export const libraryVersion = (
  db: DB,
  userId: string,
): { etag: string; updatedAt: string; count: number } => {
  const row = db
    .prepare(
      `SELECT COUNT(*) AS count, MAX(updated_at) AS updatedAt FROM exercises
       WHERE ${VISIBLE}`,
    )
    .get(userId) as { count: number | bigint; updatedAt: string | null };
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
export const syncExercises = (
  db: DB,
  userId: string,
  since: string | undefined,
  ifNoneMatch: string | undefined,
): IExerciseSync | 'not-modified' => {
  const version = libraryVersion(db, userId);
  if (etagMatches(ifNoneMatch, version.etag)) {
    return 'not-modified';
  }
  if (!since) {
    return { ...version, changed: listExercises(db, userId), deleted: [] };
  }
  const rows = db
    .prepare(
      `SELECT * FROM exercises WHERE updated_at >= ? AND ${VISIBLE}
       ORDER BY updated_at, id`,
    )
    .all(since, userId) as ExerciseRow[];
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

export const getExercise = (
  db: DB,
  id: string,
  userId: string,
): IExercise | null => {
  const row = db
    .prepare(`SELECT * FROM exercises WHERE id = ? AND ${VISIBLE}`)
    .get(id, userId) as ExerciseRow | undefined;

  return row ? toExercise(row) : null;
};

/** Ids of `exerciseIds` visible to the account (shared library or its own). */
export const visibleExerciseIds = (
  db: DB,
  userId: string,
  exerciseIds: string[],
): Set<string> => {
  const stmt = db.prepare(
    `SELECT 1 FROM exercises WHERE id = ? AND ${VISIBLE}`,
  );

  return new Set(exerciseIds.filter((id) => stmt.get(id, userId)));
};

/** Ids from `ids` that are not in the account's exercise library. */
export const missingExerciseIds = (
  db: DB,
  userId: string,
  ids: string[],
): string[] => {
  const visible = visibleExerciseIds(db, userId, [...new Set(ids)]);

  return [...new Set(ids)].filter((id) => !visible.has(id));
};

/** Own custom exercise, or a shared one when the account is the admin (owner). */
export const canEditExercise = (
  db: DB,
  id: string,
  userId: string,
): boolean => {
  const row = db
    .prepare('SELECT user_id FROM exercises WHERE id = ?')
    .get(id) as { user_id: string | null } | undefined;
  if (!row) {
    return false;
  }
  if (row.user_id) {
    return row.user_id === userId;
  }

  return (
    (
      db.prepare('SELECT is_admin FROM users WHERE id = ?').get(userId) as
        | { is_admin: number }
        | undefined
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

export const createExercise = (
  db: DB,
  userId: string,
  input: IExerciseInput,
): IExercise => {
  const id = `custom-${randomUUID()}`;
  db.prepare(
    `INSERT INTO exercises (id, name, modality, category, muscles, muscles_primary, equipment, family,
       difficulty, measurement, description, variants, prev_exercise_id, next_exercise_id,
       archived, source, is_custom, user_id)
     VALUES (@id, @name, @modality, @category, @muscles, @musclesPrimary, @equipment, @family, @difficulty,
       @measurement, @description, @variants, @prev, @next, @archived, 'custom', 1, @userId)`,
  ).run({ id, userId, ...exerciseParams(input) });

  return getExercise(db, id, userId) as IExercise;
};

/** Null when missing or not editable by this account. */
export const updateExercise = (
  db: DB,
  id: string,
  userId: string,
  input: IExerciseInput,
): IExercise | null => {
  if (!canEditExercise(db, id, userId)) {
    return null;
  }
  const result = db
    .prepare(
      `UPDATE exercises SET name = @name, modality = @modality, category = @category,
         muscles = @muscles, muscles_primary = @musclesPrimary, equipment = @equipment, family = @family,
         difficulty = @difficulty, measurement = @measurement, description = @description,
         variants = @variants, prev_exercise_id = @prev, next_exercise_id = @next,
         archived = @archived, updated_at = @now
       WHERE id = @id`,
    )
    .run({ id, now: now(), ...exerciseParams(input) });

  return result.changes ? getExercise(db, id, userId) : null;
};

export type DeleteExerciseResult = 'ok' | 'not_found' | 'not_custom' | 'in_use';

/** Only unused custom exercises can be deleted; others can be archived. */
export const deleteExercise = (
  db: DB,
  id: string,
  userId: string,
): DeleteExerciseResult => {
  const exercise = getExercise(db, id, userId);
  if (!exercise) {
    return 'not_found';
  }
  if (!exercise.isCustom) {
    return 'not_custom';
  }
  if (!canEditExercise(db, id, userId)) {
    return 'not_found';
  }
  const used =
    db.prepare('SELECT 1 FROM plan_exercises WHERE exercise_id = ?').get(id) ||
    db.prepare('SELECT 1 FROM workout_exercises WHERE exercise_id = ?').get(id);
  if (used) {
    return 'in_use';
  }
  const at = now();
  db.prepare(
    'UPDATE exercises SET deleted_at = ?, updated_at = ? WHERE id = ?',
  ).run(at, at, id);

  return 'ok';
};

// Aliases

/** Visible exercise that already uses this name or alias (normalized), other than `exceptId`. */
export const findNameOwner = (
  db: DB,
  userId: string,
  name: string,
  exceptId?: string,
): { id: string; name: string; asAlias: boolean } | null => {
  const key = normalizeExerciseName(name);
  if (!key) {
    return null;
  }
  const rows = db
    .prepare(
      `SELECT id, name, aliases FROM exercises WHERE deleted_at IS NULL AND ${VISIBLE}`,
    )
    .all(userId) as Pick<ExerciseRow, 'id' | 'name' | 'aliases'>[];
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
export const setExerciseAliases = (
  db: DB,
  id: string,
  userId: string,
  aliases: string[],
): SetAliasesResult => {
  const exercise = getExercise(db, id, userId);
  if (!exercise || !canEditExercise(db, id, userId)) {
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
    const owner = findNameOwner(db, userId, alias, id);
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
  db.prepare(
    'UPDATE exercises SET aliases = ?, updated_at = ? WHERE id = ?',
  ).run(JSON.stringify(clean), now(), id);

  return { ok: true, exercise: getExercise(db, id, userId) as IExercise };
};

// Hidden exercises (per account)

/** Ids the account hid, newest first. Only exercises it can still see. */
export const listHiddenExerciseIds = (db: DB, userId: string): string[] =>
  (
    db
      .prepare(
        `SELECT h.exercise_id AS id FROM user_hidden_exercises h
         JOIN exercises e ON e.id = h.exercise_id
         WHERE h.user_id = ? AND e.deleted_at IS NULL
         ORDER BY h.created_at DESC, h.exercise_id`,
      )
      .all(userId) as { id: string }[]
  ).map((r) => r.id);

/** False when the exercise is unknown or not visible to the account. */
export const setExerciseHidden = (
  db: DB,
  id: string,
  userId: string,
  hidden: boolean,
): boolean => {
  if (!getExercise(db, id, userId)) {
    return false;
  }
  if (hidden) {
    db.prepare(
      'INSERT OR IGNORE INTO user_hidden_exercises (user_id, exercise_id) VALUES (?, ?)',
    ).run(userId, id);
  } else {
    db.prepare(
      'DELETE FROM user_hidden_exercises WHERE user_id = ? AND exercise_id = ?',
    ).run(userId, id);
  }

  return true;
};
