/** Training frequency from calendar activities + the workout log (no double counting). */
import type { IDateRange, ITrainingSummary } from '../../shared/analytics.ts';
import type { Executor } from '../sql.ts';

import { queryAll } from '../sql.ts';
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

/**
 * Activities as shown on the calendar: calendar entries plus logged workouts,
 * where a workout linked to an entry counts once (as the workout). Name =
 * category name, custom name, or "Workout".
 */
export const calendarActivities = async (
  client: Executor,
  personId: string,
  range: IDateRange,
): Promise<ActivityRow[]> =>
  queryAll<ActivityRow>(
    client,
    `SELECT e.date, COALESCE(c.name, e.name, e.activity_id) AS name
       FROM calendar_entries e
       LEFT JOIN activity_categories c
         ON c.person_id = e.person_id AND c.id = e.activity_id
       WHERE e.person_id = @personId AND e.date BETWEEN @from AND @to
         AND e.deleted_at IS NULL
         AND NOT EXISTS (SELECT 1 FROM workout_sessions w
           WHERE w.person_id = e.person_id AND w.calendar_entry_id = e.id)
       UNION ALL
       SELECT COALESCE(e.date, w.date) AS date,
         COALESCE(c.name, ce.name, e.name, 'Workout') AS name
       FROM workout_sessions w
       LEFT JOIN calendar_entries e
         ON e.person_id = w.person_id AND e.id = w.calendar_entry_id
         AND e.deleted_at IS NULL
       LEFT JOIN activity_categories c
         ON c.person_id = w.person_id AND c.id = w.category_id
       LEFT JOIN activity_categories ce
         ON ce.person_id = e.person_id AND ce.id = e.activity_id
       WHERE w.person_id = @personId
         AND COALESCE(e.date, w.date) BETWEEN @from AND @to
       ORDER BY date`,
    { personId, from: range.from, to: range.to },
  );

export const trainingSummary = async (
  client: Executor,
  personId: string,
  range: IDateRange,
): Promise<ITrainingSummary> => {
  const activities = await calendarActivities(client, personId, range);
  const workouts = await queryAll<WorkoutRow>(
    client,
    `SELECT date, duration_min, rpe FROM workout_sessions
       WHERE person_id = ? AND date BETWEEN ? AND ? ORDER BY date`,
    [personId, range.from, range.to],
  );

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
