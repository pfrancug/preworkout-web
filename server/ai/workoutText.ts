/**
 * Compact text of logged sets for the AI (English, one line per exercise):
 *   "Chest-to-Bar Pull-Up [slow]: 1 (false grip), 1 (false grip), 1 (wrist only); rest 180s"
 * Set notes ride with their set, exercise notes in brackets.
 */
import type { IWorkout, IWorkoutSet } from '../../shared/training.ts';
import type { DB } from '../db.ts';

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

export const workoutLines = (db: DB, workout: IWorkout): string[] => {
  const names = exerciseNames(
    db,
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
export const workoutLog = (
  db: DB,
  personId: string,
  from: string,
  to: string,
  exercise: string | undefined,
  limit: number,
) => {
  const q = exercise?.trim().toLowerCase();

  return listWorkouts(db, personId, from, to)
    .slice(0, 60)
    .map((w) => {
      const full = getWorkout(db, personId, w.id);
      const lines = full ? workoutLines(db, full) : [];

      return {
        date: w.date,
        title: w.title || null,
        durationMin: w.durationMin,
        rpe: w.rpe,
        notes: full?.notes || null,
        exercises: q ? lines.filter((l) => l.toLowerCase().includes(q)) : lines,
      };
    })
    .filter((w) => w.exercises.length > 0)
    .slice(0, limit);
};
