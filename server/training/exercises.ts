/** SQL for the exercise library. */
import type { IExercise, IExerciseInput } from '../../shared/training.ts';
import type { DB } from './util.ts';

import { randomUUID } from 'node:crypto';

import { bool, now, parseList } from './util.ts';

// Exercise library

interface ExerciseRow {
  id: string;
  name: string;
  aliases: string;
  modality: IExercise['modality'];
  category: IExercise['category'];
  muscles: string;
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
}

const toExercise = (r: ExerciseRow): IExercise => ({
  id: r.id,
  name: r.name,
  aliases: parseList(r.aliases),
  modality: r.modality,
  category: r.category,
  muscles: parseList(r.muscles),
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
});

export const listExercises = (db: DB): IExercise[] =>
  (
    db
      .prepare('SELECT * FROM exercises ORDER BY name COLLATE NOCASE')
      .all() as ExerciseRow[]
  ).map(toExercise);

export const getExercise = (db: DB, id: string): IExercise | null => {
  const row = db.prepare('SELECT * FROM exercises WHERE id = ?').get(id) as
    | ExerciseRow
    | undefined;

  return row ? toExercise(row) : null;
};

/** Ids from `ids` that are not in the exercise library. */
export const missingExerciseIds = (db: DB, ids: string[]): string[] => {
  const stmt = db.prepare('SELECT 1 FROM exercises WHERE id = ?');

  return [...new Set(ids)].filter((id) => !stmt.get(id));
};

const exerciseParams = (input: IExerciseInput) => ({
  name: input.name,
  modality: input.modality,
  category: input.category,
  muscles: JSON.stringify(input.muscles),
  equipment: JSON.stringify(input.equipment),
  family: input.family,
  difficulty: input.difficulty,
  measurement: input.measurement,
  description: input.description,
  variants: JSON.stringify(input.variants),
  prev: input.prevExerciseId,
  next: input.nextExerciseId,
  archived: bool(input.archived),
});

export const createExercise = (db: DB, input: IExerciseInput): IExercise => {
  const id = `custom-${randomUUID()}`;
  db.prepare(
    `INSERT INTO exercises (id, name, modality, category, muscles, equipment, family,
       difficulty, measurement, description, variants, prev_exercise_id, next_exercise_id,
       archived, source, is_custom)
     VALUES (@id, @name, @modality, @category, @muscles, @equipment, @family, @difficulty,
       @measurement, @description, @variants, @prev, @next, @archived, 'custom', 1)`,
  ).run({ id, ...exerciseParams(input) });

  return getExercise(db, id) as IExercise;
};

export const updateExercise = (
  db: DB,
  id: string,
  input: IExerciseInput,
): IExercise | null => {
  const result = db
    .prepare(
      `UPDATE exercises SET name = @name, modality = @modality, category = @category,
         muscles = @muscles, equipment = @equipment, family = @family,
         difficulty = @difficulty, measurement = @measurement, description = @description,
         variants = @variants, prev_exercise_id = @prev, next_exercise_id = @next,
         archived = @archived, updated_at = @now
       WHERE id = @id`,
    )
    .run({ id, now: now(), ...exerciseParams(input) });

  return result.changes ? getExercise(db, id) : null;
};

export type DeleteExerciseResult = 'ok' | 'not_found' | 'not_custom' | 'in_use';

/** Only unused custom exercises can be deleted; others can be archived. */
export const deleteExercise = (db: DB, id: string): DeleteExerciseResult => {
  const exercise = getExercise(db, id);
  if (!exercise) {
    return 'not_found';
  }
  if (!exercise.isCustom) {
    return 'not_custom';
  }
  const used =
    db.prepare('SELECT 1 FROM plan_exercises WHERE exercise_id = ?').get(id) ||
    db.prepare('SELECT 1 FROM workout_exercises WHERE exercise_id = ?').get(id);
  if (used) {
    return 'in_use';
  }
  db.prepare('DELETE FROM exercises WHERE id = ?').run(id);

  return 'ok';
};
