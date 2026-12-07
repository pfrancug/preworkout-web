/**
 * Compact text of logged sets for the AI (English, one line per exercise):
 *   "Chest-to-Bar Pull-Up [slow]: 1 (false grip), 1 (false grip), 1 (wrist only); rest 180s"
 * Set notes ride with their set, exercise notes in brackets.
 */
import type { IWorkout, IWorkoutSet } from '../../shared/training.ts';
import type { Executor } from '../sql.ts';

import { formatSetSteps } from '../../shared/workoutSets.ts';
import { getWorkout, listWorkouts } from '../training/workouts.ts';
import { exerciseNames } from './planFacts.ts';

const MAX_LINE = 240;

const setText = (s: IWorkoutSet): string => {
  const stepped = formatSetSteps(s, '?');
  const value =
    stepped ??
    (s.reps !== null
      ? `${s.reps}`
      : s.holdSeconds !== null
        ? `${s.holdSeconds}s hold`
        : s.durationSeconds !== null
          ? `${s.durationSeconds}s`
          : s.distanceM !== null
            ? `${s.distanceM}m`
            : '?');
  const parts = [
    s.isWarmup ? 'warm-up' : null,
    s.weightKg ? `+${s.weightKg}kg` : null,
    s.assistance !== 'none' ? s.assistanceNote || s.assistance : null,
    s.rpe !== null ? `RPE ${s.rpe}` : null,
    s.notes.trim() || null,
  ].filter(Boolean);

  return parts.length > 0 ? `${value} (${parts.join(', ')})` : value;
};

export const workoutLines = async (
  client: Executor,
  workout: IWorkout,
): Promise<string[]> => {
  const names = await exerciseNames(
    client,
    workout.exercises.flatMap((e) => [e.exerciseId, ...e.sequence]),
  );

  return workout.exercises.map((e) => {
    const ids = e.sequence.length > 0 ? e.sequence : [e.exerciseId];
    const name = ids.map((id) => names.get(id) ?? id).join(' -> ');
    const extra = [e.variant, e.notes.trim(), e.groupId ? 'superset' : null]
      .filter(Boolean)
      .join(', ');
    const rest = e.sets.find((s) => s.restSeconds !== null)?.restSeconds;
    const body =
      e.kind === 'session'
        ? `session ${e.sets[0]?.durationSeconds ?? 0}s${
            e.sets[0]?.attempts ? `, ${e.sets[0].attempts} attempts` : ''
          }${e.sets[0]?.notes.trim() ? ` (${e.sets[0].notes.trim()})` : ''}`
        : e.sets.map(setText).join(', ');
    const line = `${name}${extra ? ` [${extra}]` : ''}: ${body}${
      e.kind === 'session' ? '' : rest ? `; rest ${rest}s` : ''
    }`;

    return line.length > MAX_LINE ? `${line.slice(0, MAX_LINE - 1)}…` : line;
  });
};

/** Logged workouts in a range with every set (for the get_workout_log tool). */
export const workoutLog = async (
  client: Executor,
  personId: string,
  from: string,
  to: string,
  exercise: string | undefined,
  limit: number,
) => {
  const q = exercise?.trim().toLowerCase();
  const summaries = (await listWorkouts(client, personId, from, to)).slice(
    0,
    60,
  );
  const out: Array<{
    date: string;
    title: string | null;
    durationMin: number | null;
    rpe: number | null;
    notes: string | null;
    exercises: string[];
  }> = [];
  for (const w of summaries) {
    const full = await getWorkout(client, personId, w.id);
    const lines = full ? await workoutLines(client, full) : [];
    const exercises = q
      ? lines.filter((l) => l.toLowerCase().includes(q))
      : lines;
    if (exercises.length > 0) {
      out.push({
        date: w.date,
        title: w.title || null,
        durationMin: w.durationMin,
        rpe: w.rpe,
        notes: full?.notes || null,
        exercises,
      });
    }
  }

  return out.slice(0, limit);
};
