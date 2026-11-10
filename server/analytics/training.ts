/** Training frequency from calendar activities + the workout log. */
import type { IDateRange, ITrainingSummary } from '../../shared/analytics.ts';
import type { DB } from '../db.ts';

import { diffDays, mean, round } from './dates.ts';

interface ActivityRow {
  date: string;
  name: string | null;
}

interface WorkoutRow {
  date: string;
  duration_min: number | null;
  rpe: number | null;
}

/** Calendar activities with a display name (category name or custom name). */
export const calendarActivities = (
  db: DB,
  personId: string,
  range: IDateRange,
): ActivityRow[] =>
  db
    .prepare(
      `SELECT e.date, COALESCE(c.name, e.name, e.activity_id) AS name
       FROM calendar_entries e
       LEFT JOIN activity_categories c
         ON c.person_id = e.person_id AND c.id = e.activity_id
       WHERE e.person_id = ? AND e.date BETWEEN ? AND ?
       ORDER BY e.date`,
    )
    .all(personId, range.from, range.to) as ActivityRow[];

export const trainingSummary = (
  db: DB,
  personId: string,
  range: IDateRange,
): ITrainingSummary => {
  const activities = calendarActivities(db, personId, range);
  const workouts = db
    .prepare(
      `SELECT date, duration_min, rpe FROM workout_sessions
       WHERE person_id = ? AND date BETWEEN ? AND ? ORDER BY date`,
    )
    .all(personId, range.from, range.to) as WorkoutRow[];

  const counts = new Map<string, number>();
  for (const a of activities) {
    const name = a.name ?? 'Other';
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }

  const days = [
    ...new Set([...activities, ...workouts].map((r) => r.date)),
  ].sort();
  let longestGap = days.length ? 0 : range.days;
  let previous: string | null = null;
  for (const day of days) {
    const gap = previous
      ? diffDays(previous, day) - 1
      : diffDays(range.from, day);
    longestGap = Math.max(longestGap, gap);
    previous = day;
  }
  if (previous) {
    longestGap = Math.max(longestGap, diffDays(previous, range.to));
  }

  return {
    activities: activities.length,
    activitiesPerWeek: round((activities.length / range.days) * 7) ?? 0,
    byCategory: [...counts.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count),
    workouts: workouts.length,
    workoutMinutes: workouts.reduce((s, w) => s + (w.duration_min ?? 0), 0),
    avgWorkoutRpe: round(
      mean(workouts.map((w) => w.rpe).filter((v): v is number => v !== null)),
    ),
    trainingDays: days.length,
    longestGapDays: longestGap,
    lastTrainingDate: days[days.length - 1] ?? null,
  };
};
