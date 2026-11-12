/** SQL for workout logs (session -> exercises -> sets). */
import type {
  IWorkout,
  IWorkoutInput,
  IWorkoutSummary,
} from '../../shared/training.ts';
import type { DB } from './util.ts';

import { randomUUID } from 'node:crypto';

import { linkWorkoutSource } from './sources.ts';
import { bool, now, parseList } from './util.ts';

// Workout logs

interface WorkoutRow {
  id: string;
  date: string;
  title: string;
  category_id: string | null;
  calendar_entry_id: string | null;
  plan_day_id: string | null;
  duration_min: number | null;
  rpe: number | null;
  notes: string;
  created_at: string;
  updated_at: string;
}

interface WorkoutExerciseRow {
  id: string;
  exercise_id: string;
  plan_exercise_id: string | null;
  variant: string | null;
  notes: string;
  group_id: string | null;
  sequence: string;
}

interface WorkoutSetRow {
  workout_exercise_id: string;
  is_warmup: number;
  reps: number | null;
  hold_seconds: number | null;
  weight_kg: number | null;
  distance_m: number | null;
  duration_seconds: number | null;
  assistance: IWorkout['exercises'][number]['sets'][number]['assistance'];
  assistance_note: string;
  rpe: number | null;
  rir: number | null;
  rest_seconds: number | null;
  notes: string;
}

export const listWorkouts = (
  db: DB,
  personId: string,
  from: string | null,
  to: string | null,
): IWorkoutSummary[] => {
  const rows = db
    .prepare(
      `SELECT w.id, w.date, w.title, w.category_id, w.calendar_entry_id, w.plan_day_id, w.duration_min, w.rpe,
         d.name AS plan_day_name, p.name AS plan_name,
         (SELECT COUNT(*) FROM workout_exercises we WHERE we.session_id = w.id) AS exercise_count,
         (SELECT COUNT(*) FROM workout_sets s JOIN workout_exercises we
            ON we.id = s.workout_exercise_id WHERE we.session_id = w.id) AS set_count,
         (SELECT json_group_array(name) FROM (SELECT e.name FROM workout_exercises we
            JOIN exercises e ON e.id = we.exercise_id
            WHERE we.session_id = w.id ORDER BY we.sort_index)) AS exercise_names,
         (SELECT json_group_array(exercise_id) FROM (SELECT we.exercise_id FROM workout_exercises we
            WHERE we.session_id = w.id ORDER BY we.sort_index)) AS exercise_ids,
         (SELECT json_group_array(line) FROM (SELECT e.name || ' set ' || (s.sort_index + 1) || ': ' || substr(trim(s.notes), 1, 80) AS line
            FROM workout_sets s JOIN workout_exercises we ON we.id = s.workout_exercise_id
            JOIN exercises e ON e.id = we.exercise_id
            WHERE we.session_id = w.id AND trim(s.notes) <> ''
            ORDER BY we.sort_index, s.sort_index LIMIT 20)) AS set_notes
       FROM workout_sessions w
       LEFT JOIN plan_days d ON d.id = w.plan_day_id
       LEFT JOIN training_plans p ON p.id = d.plan_id
       WHERE w.person_id = @personId
         AND (@from IS NULL OR w.date >= @from) AND (@to IS NULL OR w.date <= @to)
       ORDER BY w.date DESC, w.created_at DESC`,
    )
    .all({ personId, from, to }) as (WorkoutRow & {
    plan_day_name: string | null;
    plan_name: string | null;
    exercise_count: number;
    set_count: number;
    exercise_names: string;
    exercise_ids: string;
    set_notes: string;
  })[];

  return rows.map((r) => ({
    id: r.id,
    date: r.date,
    title: r.title,
    categoryId: r.category_id,
    calendarEntryId: r.calendar_entry_id,
    planDayId: r.plan_day_id,
    planDayName: r.plan_day_name,
    planName: r.plan_name,
    durationMin: r.duration_min,
    rpe: r.rpe,
    exerciseCount: r.exercise_count,
    setCount: r.set_count,
    exerciseNames: parseList(r.exercise_names),
    exerciseIds: parseList(r.exercise_ids),
    setNotes: parseList(r.set_notes),
  }));
};

export const getWorkout = (
  db: DB,
  personId: string,
  workoutId: string,
): IWorkout | null => {
  const w = db
    .prepare('SELECT * FROM workout_sessions WHERE id = ? AND person_id = ?')
    .get(workoutId, personId) as WorkoutRow | undefined;
  if (!w) {
    return null;
  }
  const exercises = db
    .prepare(
      `SELECT id, exercise_id, plan_exercise_id, variant, notes, group_id, sequence FROM workout_exercises
       WHERE session_id = ? ORDER BY sort_index`,
    )
    .all(workoutId) as WorkoutExerciseRow[];
  const sets = db
    .prepare(
      `SELECT s.* FROM workout_sets s JOIN workout_exercises we ON we.id = s.workout_exercise_id
       WHERE we.session_id = ? ORDER BY s.sort_index`,
    )
    .all(workoutId) as WorkoutSetRow[];

  return {
    id: w.id,
    date: w.date,
    title: w.title,
    categoryId: w.category_id,
    calendarEntryId: w.calendar_entry_id,
    planDayId: w.plan_day_id,
    durationMin: w.duration_min,
    rpe: w.rpe,
    notes: w.notes,
    createdAt: w.created_at,
    updatedAt: w.updated_at,
    exercises: exercises.map((e) => ({
      id: e.id,
      exerciseId: e.exercise_id,
      planExerciseId: e.plan_exercise_id,
      variant: e.variant,
      notes: e.notes,
      groupId: e.group_id,
      sequence: parseList(e.sequence),
      sets: sets
        .filter((s) => s.workout_exercise_id === e.id)
        .map((s) => ({
          isWarmup: s.is_warmup === 1,
          reps: s.reps,
          holdSeconds: s.hold_seconds,
          weightKg: s.weight_kg,
          distanceM: s.distance_m,
          durationSeconds: s.duration_seconds,
          assistance: s.assistance,
          assistanceNote: s.assistance_note,
          rpe: s.rpe,
          rir: s.rir,
          restSeconds: s.rest_seconds,
          notes: s.notes,
        })),
    })),
  };
};

/** Replace all exercises + sets of a session (ids are regenerated server-side). */
const writeWorkoutItems = (db: DB, workoutId: string, input: IWorkoutInput) => {
  db.prepare('DELETE FROM workout_exercises WHERE session_id = ?').run(
    workoutId,
  );
  const planExerciseExists = db.prepare(
    'SELECT 1 FROM plan_exercises WHERE id = ?',
  );
  const insertExercise = db.prepare(
    `INSERT INTO workout_exercises (id, session_id, exercise_id, plan_exercise_id,
       sort_index, variant, notes, group_id, sequence)
     VALUES (@id, @sessionId, @exerciseId, @planExerciseId, @sortIndex, @variant, @notes,
       @groupId, @sequence)`,
  );
  const insertSet = db.prepare(
    `INSERT INTO workout_sets (workout_exercise_id, sort_index, is_warmup, reps,
       hold_seconds, weight_kg, distance_m, duration_seconds, assistance, assistance_note,
       rpe, rir, rest_seconds, notes)
     VALUES (@exerciseRowId, @sortIndex, @isWarmup, @reps, @holdSeconds, @weightKg,
       @distanceM, @durationSeconds, @assistance, @assistanceNote, @rpe, @rir,
       @restSeconds, @notes)`,
  );

  input.exercises.forEach((ex, exIndex) => {
    const rowId = randomUUID();
    insertExercise.run({
      id: rowId,
      sessionId: workoutId,
      // A sequence is stored under its first exercise
      exerciseId: ex.sequence[0] ?? ex.exerciseId,
      planExerciseId:
        ex.planExerciseId && planExerciseExists.get(ex.planExerciseId)
          ? ex.planExerciseId
          : null,
      sortIndex: exIndex,
      variant: ex.variant,
      notes: ex.notes,
      groupId: ex.groupId,
      sequence: JSON.stringify(ex.sequence),
    });
    ex.sets.forEach((set, setIndex) => {
      insertSet.run({
        ...set,
        exerciseRowId: rowId,
        sortIndex: setIndex,
        isWarmup: bool(set.isWarmup),
      });
    });
  });
};

const workoutParams = (input: IWorkoutInput) => ({
  date: input.date,
  title: input.title,
  categoryId: input.categoryId,
  calendarEntryId: input.calendarEntryId,
  planDayId: input.planDayId,
  durationMin: input.durationMin,
  rpe: input.rpe,
  notes: input.notes,
});

export const createWorkout = (
  db: DB,
  personId: string,
  input: IWorkoutInput,
): IWorkout => {
  const id = input.id?.trim() || randomUUID();
  const existing = getWorkout(db, personId, id);
  if (existing) {
    return existing;
  }
  db.transaction(() => {
    db.prepare(
      `INSERT INTO workout_sessions (id, person_id, date, title, category_id,
         calendar_entry_id, plan_day_id, duration_min, rpe, notes)
       VALUES (@id, @personId, @date, @title, @categoryId, @calendarEntryId, @planDayId,
         @durationMin, @rpe, @notes)`,
    ).run({ id, personId, ...workoutParams(input) });
    writeWorkoutItems(db, id, input);
    if (input.sourceId) {
      // Quick log: link the source record and keep what was saved
      const { sourceId, ...snapshot } = input;
      linkWorkoutSource(db, personId, sourceId, id, snapshot);
    }
  })();

  return getWorkout(db, personId, id) as IWorkout;
};

export const updateWorkout = (
  db: DB,
  personId: string,
  workoutId: string,
  input: IWorkoutInput,
): IWorkout | null => {
  const exists = db
    .prepare('SELECT 1 FROM workout_sessions WHERE id = ? AND person_id = ?')
    .get(workoutId, personId);
  if (!exists) {
    return null;
  }
  db.transaction(() => {
    db.prepare(
      `UPDATE workout_sessions SET date = @date, title = @title, category_id = @categoryId,
         calendar_entry_id = @calendarEntryId, plan_day_id = @planDayId,
         duration_min = @durationMin, rpe = @rpe, notes = @notes, updated_at = @now
       WHERE id = @id`,
    ).run({ id: workoutId, now: now(), ...workoutParams(input) });
    writeWorkoutItems(db, workoutId, input);
  })();

  return getWorkout(db, personId, workoutId);
};

export const deleteWorkout = (
  db: DB,
  personId: string,
  workoutId: string,
): boolean =>
  db
    .prepare('DELETE FROM workout_sessions WHERE id = ? AND person_id = ?')
    .run(workoutId, personId).changes > 0;
