/** Per-exercise progress from the workout log (13.4): best sets and volume. */
import type {
  IDateRange,
  IExerciseBest,
  IExerciseProgress,
} from '../../shared/analytics.ts';
import type { Executor } from '../sql.ts';

import { parseStoredSteps, stepHasValue } from '../../shared/workoutSets.ts';
import { queryAll } from '../sql.ts';
import { parseList } from '../training/util.ts';
import { previousRange } from './dates.ts';

interface SetRow {
  exercise_id: string;
  name: string;
  measurement: string;
  session_id: string;
  date: string;
  reps: number | null;
  hold_seconds: number | null;
  weight_kg: number | null;
}

const workingSets = async (
  client: Executor,
  personId: string,
  range: IDateRange,
  exerciseIds?: string[],
): Promise<SetRow[]> => {
  const filter = '';

  const rows = await queryAll<
    SetRow & {
      sequence: string;
      steps: string;
    }
  >(
    client,
    `SELECT we.exercise_id, we.sequence, s.steps, x.name, x.measurement,
              ws.id AS session_id, ws.date, s.reps, s.hold_seconds, s.weight_kg
       FROM workout_sets s
       JOIN workout_exercises we ON we.id = s.workout_exercise_id
       JOIN workout_sessions ws ON ws.id = we.session_id
       JOIN exercises x ON x.id = we.exercise_id
       WHERE ws.person_id = ? AND ws.date BETWEEN ? AND ? AND s.is_warmup = 0
         ${filter}
       ORDER BY ws.date`,
    [personId, range.from, range.to],
  );

  return await expandWorkingSets(client, rows, exerciseIds);
};

const exerciseMeta = async (
  client: Executor,
): Promise<Map<string, { name: string; measurement: string }>> => {
  const rows = await queryAll<{
    id: string;
    name: string;
    measurement: string;
  }>(client, 'SELECT id, name, measurement FROM exercises');

  return new Map(
    rows.map((row) => [
      row.id,
      { name: row.name, measurement: row.measurement },
    ]),
  );
};

const expandWorkingSets = async (
  client: Executor,
  rows: (SetRow & { sequence: string; steps: string })[],
  exerciseIds?: string[],
): Promise<SetRow[]> => {
  const meta = await exerciseMeta(client);
  const allowed = exerciseIds?.length ? new Set(exerciseIds) : null;
  const out: SetRow[] = [];
  for (const row of rows) {
    const sequence = parseList(row.sequence);
    const steps = parseStoredSteps(row.steps);
    if (sequence.length > 1) {
      if (steps.length === 0) {
        continue;
      }
      for (const step of steps) {
        if (!stepHasValue(step)) {
          continue;
        }
        if (allowed && !allowed.has(step.exerciseId)) {
          continue;
        }
        const info = meta.get(step.exerciseId);
        out.push({
          exercise_id: step.exerciseId,
          name: info?.name ?? row.name,
          measurement: info?.measurement ?? row.measurement,
          session_id: row.session_id,
          date: row.date,
          reps: step.reps,
          hold_seconds: step.holdSeconds,
          weight_kg: row.weight_kg,
        });
      }
      continue;
    }
    if (allowed && !allowed.has(row.exercise_id)) {
      continue;
    }
    out.push(row);
  }

  return out;
};

const maxOf = (values: (number | null)[]): number | null => {
  const present = values.filter((v): v is number => v !== null && v > 0);

  return present.length ? Math.max(...present) : null;
};

const best = (sets: SetRow[]): IExerciseBest => ({
  maxReps: maxOf(sets.map((s) => s.reps)),
  maxHoldSeconds: maxOf(sets.map((s) => s.hold_seconds)),
  maxWeightKg: maxOf(sets.map((s) => s.weight_kg)),
  totalReps: sets.reduce((sum, s) => sum + (s.reps ?? 0), 0),
  totalHoldSeconds: sets.reduce((sum, s) => sum + (s.hold_seconds ?? 0), 0),
  volumeKg: Math.round(
    sets.reduce((sum, s) => sum + (s.reps ?? 0) * (s.weight_kg ?? 0), 0),
  ),
  sets: sets.length,
  sessions: new Set(sets.map((s) => s.session_id)).size,
});

const groupBy = (sets: SetRow[]) => {
  const map = new Map<string, SetRow[]>();
  for (const s of sets) {
    map.set(s.exercise_id, [...(map.get(s.exercise_id) ?? []), s]);
  }

  return map;
};

/** Exercises trained in the range, most recently trained first. */
export const exerciseProgress = async (
  client: Executor,
  personId: string,
  range: IDateRange,
  options: { exerciseIds?: string[]; limit?: number } = {},
): Promise<IExerciseProgress[]> => {
  const current = groupBy(
    await workingSets(client, personId, range, options.exerciseIds),
  );
  const ids = [...current.keys()];
  const previous = ids.length
    ? groupBy(await workingSets(client, personId, previousRange(range), ids))
    : new Map<string, SetRow[]>();

  return ids
    .map((id) => {
      const sets = current.get(id) ?? [];
      const prev = previous.get(id);

      return {
        exerciseId: id,
        name: sets[0].name,
        measurement: sets[0].measurement,
        lastDate: sets[sets.length - 1].date,
        current: best(sets),
        previous: prev?.length ? best(prev) : null,
      };
    })
    .sort((a, b) => b.lastDate.localeCompare(a.lastDate))
    .slice(0, options.limit ?? 50);
};
