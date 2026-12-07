/** SQL for workout logs (session -> exercises -> sets). */
import type {
  IWorkout,
  IWorkoutInput,
  IWorkoutSummary,
} from '../../shared/training.ts';
import type { Executor } from '../sql.ts';
import type { SqlValue } from '../sql.ts';
import type { Client } from '@libsql/client';

import { randomUUID } from 'node:crypto';

import { applyStepsToSet, parseStoredSteps } from '../../shared/workoutSets.ts';
import { queryAll, queryOne, runSql, withWriteTx } from '../sql.ts';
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
  kind: 'sets' | 'session';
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
  steps: string;
  attempts: number | null;
}

export const listWorkouts = async (
  client: Executor,
  personId: string,
  from: string | null,
  to: string | null,
): Promise<IWorkoutSummary[]> => {
  const rows = await queryAll<
    WorkoutRow & {
      plan_day_name: string | null;
      plan_name: string | null;
      exercise_count: number;
      set_count: number;
      exercise_names: string;
      exercise_ids: string;
      set_notes: string;
    }
  >(
    client,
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
    { personId, from, to },
  );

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

export const getWorkout = async (
  client: Executor,
  personId: string,
  workoutId: string,
): Promise<IWorkout | null> => {
  const w = await queryOne<WorkoutRow>(
    client,
    'SELECT * FROM workout_sessions WHERE id = ? AND person_id = ?',
    [workoutId, personId],
  );
  if (!w) {
    return null;
  }
  const exercises = await queryAll<WorkoutExerciseRow>(
    client,
    `SELECT id, exercise_id, plan_exercise_id, variant, notes, group_id, sequence, kind FROM workout_exercises
       WHERE session_id = ? ORDER BY sort_index`,
    [workoutId],
  );
  const sets = await queryAll<WorkoutSetRow>(
    client,
    `SELECT s.* FROM workout_sets s JOIN workout_exercises we ON we.id = s.workout_exercise_id
       WHERE we.session_id = ? ORDER BY s.sort_index`,
    [workoutId],
  );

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
      kind: e.kind === 'session' ? 'session' : 'sets',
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
          attempts: s.attempts,
          steps: parseStoredSteps(s.steps),
        })),
    })),
  };
};

const SQLITE_VAR_CHUNK = 40;

/** One or more multi-row INSERTs (keeps Turso primary round-trips small). */
const insertRows = async (
  exec: Executor,
  sqlHead: string,
  rowWidth: number,
  params: SqlValue[],
): Promise<void> => {
  const rowCount = params.length / rowWidth;
  if (rowCount === 0) {
    return;
  }
  for (let i = 0; i < rowCount; i += SQLITE_VAR_CHUNK) {
    const n = Math.min(SQLITE_VAR_CHUNK, rowCount - i);
    const values = Array.from(
      { length: n },
      () => `(${Array.from({ length: rowWidth }, () => '?').join(',')})`,
    ).join(',');
    await runSql(
      exec,
      `${sqlHead} VALUES ${values}`,
      params.slice(i * rowWidth, (i + n) * rowWidth),
    );
  }
};

const existingPlanExerciseIds = async (
  exec: Executor,
  ids: string[],
): Promise<Set<string>> => {
  const unique = [...new Set(ids.filter(Boolean))];
  if (unique.length === 0) {
    return new Set();
  }
  const found = new Set<string>();
  for (let i = 0; i < unique.length; i += SQLITE_VAR_CHUNK) {
    const slice = unique.slice(i, i + SQLITE_VAR_CHUNK);
    const rows = await queryAll<{ id: string }>(
      exec,
      `SELECT id FROM plan_exercises WHERE id IN (${slice.map(() => '?').join(',')})`,
      slice,
    );
    for (const row of rows) {
      found.add(row.id);
    }
  }

  return found;
};

const workoutFromWritten = (
  id: string,
  input: IWorkoutInput,
  exercises: IWorkout['exercises'],
  timestamps?: { createdAt: string; updatedAt: string },
): IWorkout => {
  const at = now();

  return {
    id,
    date: input.date,
    title: input.title,
    categoryId: input.categoryId,
    calendarEntryId: input.calendarEntryId,
    planDayId: input.planDayId,
    durationMin: input.durationMin,
    rpe: input.rpe,
    notes: input.notes,
    createdAt: timestamps?.createdAt ?? at,
    updatedAt: timestamps?.updatedAt ?? at,
    exercises,
  };
};

/** Replace all exercises + sets of a session (ids are regenerated server-side). */
const writeWorkoutItems = async (
  exec: Executor,
  workoutId: string,
  input: IWorkoutInput,
): Promise<IWorkout['exercises']> => {
  await runSql(exec, 'DELETE FROM workout_exercises WHERE session_id = ?', [
    workoutId,
  ]);
  const validPlanExercise = await existingPlanExerciseIds(
    exec,
    input.exercises.flatMap((ex) =>
      ex.planExerciseId ? [ex.planExerciseId] : [],
    ),
  );
  const exerciseParams: SqlValue[] = [];
  const setParams: SqlValue[] = [];
  const written: IWorkout['exercises'] = [];

  input.exercises.forEach((ex, exIndex) => {
    const rowId = randomUUID();
    exerciseParams.push(
      rowId,
      workoutId,
      // A sequence is stored under its first exercise
      ex.sequence[0] ?? ex.exerciseId,
      ex.planExerciseId && validPlanExercise.has(ex.planExerciseId)
        ? ex.planExerciseId
        : null,
      exIndex,
      ex.variant,
      ex.notes,
      ex.groupId,
      JSON.stringify(ex.sequence),
      ex.kind === 'session' ? 'session' : 'sets',
    );
    const sets = ex.sets.map((set) => applyStepsToSet(set, ex.sequence));
    sets.forEach((set, setIndex) => {
      setParams.push(
        rowId,
        setIndex,
        bool(set.isWarmup),
        set.reps,
        set.holdSeconds,
        set.weightKg,
        set.distanceM,
        set.durationSeconds,
        set.assistance,
        set.assistanceNote,
        set.rpe,
        set.rir,
        set.restSeconds,
        set.notes,
        set.attempts ?? null,
        JSON.stringify(set.steps),
      );
    });
    written.push({
      id: rowId,
      exerciseId: ex.sequence[0] ?? ex.exerciseId,
      planExerciseId:
        ex.planExerciseId && validPlanExercise.has(ex.planExerciseId)
          ? ex.planExerciseId
          : null,
      variant: ex.variant,
      notes: ex.notes,
      groupId: ex.groupId,
      sequence: ex.sequence,
      kind: ex.kind === 'session' ? 'session' : 'sets',
      sets,
    });
  });

  await insertRows(
    exec,
    `INSERT INTO workout_exercises (id, session_id, exercise_id, plan_exercise_id,
       sort_index, variant, notes, group_id, sequence, kind)`,
    10,
    exerciseParams,
  );
  await insertRows(
    exec,
    `INSERT INTO workout_sets (workout_exercise_id, sort_index, is_warmup, reps,
       hold_seconds, weight_kg, distance_m, duration_seconds, assistance, assistance_note,
       rpe, rir, rest_seconds, notes, attempts, steps)`,
    16,
    setParams,
  );

  return written;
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

export const createWorkout = async (
  client: Client,
  personId: string,
  input: IWorkoutInput,
): Promise<IWorkout> => {
  const started = Date.now();
  const id = input.id?.trim() || randomUUID();
  const exists = await queryOne(
    client,
    'SELECT 1 FROM workout_sessions WHERE id = ? AND person_id = ?',
    [id, personId],
  );
  if (exists) {
    return (await getWorkout(client, personId, id)) as IWorkout;
  }
  let exercises: IWorkout['exercises'] = [];
  await withWriteTx(client, async (tx) => {
    await runSql(
      tx,
      `INSERT INTO workout_sessions (id, person_id, date, title, category_id,
         calendar_entry_id, plan_day_id, duration_min, rpe, notes)
       VALUES (@id, @personId, @date, @title, @categoryId, @calendarEntryId, @planDayId,
         @durationMin, @rpe, @notes)`,
      { id, personId, ...workoutParams(input) },
    );
    exercises = await writeWorkoutItems(tx, id, input);
    if (input.sourceId) {
      // Quick log: link the source record and keep what was saved
      const { sourceId, ...snapshot } = input;
      await linkWorkoutSource(tx, personId, sourceId, id, snapshot);
    }
  });
  const setCount = input.exercises.reduce((n, ex) => n + ex.sets.length, 0);
  console.log(
    `createWorkout exercises=${input.exercises.length} sets=${setCount} ${Date.now() - started}ms`,
  );

  return workoutFromWritten(id, input, exercises);
};

export const updateWorkout = async (
  client: Client,
  personId: string,
  workoutId: string,
  input: IWorkoutInput,
): Promise<IWorkout | null> => {
  const started = Date.now();
  const row = await queryOne<{ created_at: string }>(
    client,
    'SELECT created_at FROM workout_sessions WHERE id = ? AND person_id = ?',
    [workoutId, personId],
  );
  if (!row) {
    return null;
  }
  const updatedAt = now();
  let exercises: IWorkout['exercises'] = [];
  await withWriteTx(client, async (tx) => {
    await runSql(
      tx,
      `UPDATE workout_sessions SET date = @date, title = @title, category_id = @categoryId,
         calendar_entry_id = @calendarEntryId, plan_day_id = @planDayId,
         duration_min = @durationMin, rpe = @rpe, notes = @notes, updated_at = @now
       WHERE id = @id`,
      { id: workoutId, now: updatedAt, ...workoutParams(input) },
    );
    exercises = await writeWorkoutItems(tx, workoutId, input);
  });
  const setCount = input.exercises.reduce((n, ex) => n + ex.sets.length, 0);
  console.log(
    `updateWorkout exercises=${input.exercises.length} sets=${setCount} ${Date.now() - started}ms`,
  );

  return workoutFromWritten(workoutId, input, exercises, {
    createdAt: row.created_at,
    updatedAt,
  });
};

export const deleteWorkout = async (
  client: Executor,
  personId: string,
  workoutId: string,
): Promise<boolean> =>
  (
    await runSql(
      client,
      'DELETE FROM workout_sessions WHERE id = ? AND person_id = ?',
      [workoutId, personId],
    )
  ).changes > 0;
