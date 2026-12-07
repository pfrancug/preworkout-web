/** SQL for the Apple Health sync tables (db/migrations/027_health_sync.sql). */
import type {
  IHealthDay,
  IHealthExportWorkout,
  IHealthSampleInput,
  IHealthStepsDay,
  IHealthStepsHour,
  IHealthWorkout,
  IHealthWorkoutInput,
} from '../../shared/health.ts';
import type { Executor } from '../sql.ts';
import type { Client } from '@libsql/client';

import { queryAll, queryOne, runSql, withWriteTx } from '../sql.ts';

const NOW = `strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`;

export const upsertHealthSamples = async (
  client: Client,
  personId: string,
  samples: IHealthSampleInput[],
  deleted: string[],
): Promise<{ upserted: number; deleted: number }> =>
  withWriteTx(client, async (tx) => {
    const upsertSql = `INSERT INTO health_samples
         (person_id, uuid, type, date, start_at, end_at, value, source_name, source_bundle, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ${NOW})
       ON CONFLICT (person_id, uuid) DO UPDATE SET
         type = excluded.type,
         date = excluded.date,
         start_at = excluded.start_at,
         end_at = excluded.end_at,
         value = excluded.value,
         source_name = excluded.source_name,
         source_bundle = excluded.source_bundle,
         updated_at = excluded.updated_at`;
    const removeSql =
      'DELETE FROM health_samples WHERE person_id = ? AND uuid = ?';
    for (const s of samples) {
      await runSql(tx, upsertSql, [
        personId,
        s.uuid,
        s.type,
        s.date,
        s.start,
        s.end,
        s.value,
        s.sourceName,
        s.sourceBundle,
      ]);
    }
    let removed = 0;
    for (const id of deleted) {
      removed += (await runSql(tx, removeSql, [personId, id])).changes;
    }

    return { upserted: samples.length, deleted: removed };
  });

/** Replace whole days of hourly steps (hours with 0 steps are not stored). */
export const replaceHealthSteps = async (
  client: Client,
  personId: string,
  days: IHealthStepsDay[],
): Promise<number> =>
  withWriteTx(client, async (tx) => {
    const clearSql =
      'DELETE FROM health_steps WHERE person_id = ? AND date = ?';
    const insertSql = `INSERT INTO health_steps (person_id, date, hour, steps, updated_at)
       VALUES (?, ?, ?, ?, ${NOW})`;
    for (const day of days) {
      await runSql(tx, clearSql, [personId, day.date]);
      for (const [hour, steps] of day.hours.entries()) {
        if (steps > 0) {
          await runSql(tx, insertSql, [
            personId,
            day.date,
            hour,
            Math.round(steps),
          ]);
        }
      }
    }

    return days.length;
  });

export const upsertHealthWorkouts = async (
  client: Client,
  personId: string,
  workouts: IHealthWorkoutInput[],
  deleted: string[],
): Promise<{ upserted: number; deleted: number }> =>
  withWriteTx(client, async (tx) => {
    const upsertSql = `INSERT INTO health_workouts
         (person_id, uuid, date, start_at, end_at, activity_type, activity_name, duration_sec,
          kcal, distance_m, avg_hr, max_hr, min_hr, elevation_m, step_count, swim_strokes, indoor,
          source_name, source_bundle, device, metadata_json, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ${NOW})
       ON CONFLICT (person_id, uuid) DO UPDATE SET
         date = excluded.date,
         start_at = excluded.start_at,
         end_at = excluded.end_at,
         activity_type = excluded.activity_type,
         activity_name = excluded.activity_name,
         duration_sec = excluded.duration_sec,
         kcal = excluded.kcal,
         distance_m = excluded.distance_m,
         avg_hr = excluded.avg_hr,
         max_hr = excluded.max_hr,
         min_hr = excluded.min_hr,
         elevation_m = excluded.elevation_m,
         step_count = excluded.step_count,
         swim_strokes = excluded.swim_strokes,
         indoor = excluded.indoor,
         source_name = excluded.source_name,
         source_bundle = excluded.source_bundle,
         device = excluded.device,
         metadata_json = excluded.metadata_json,
         updated_at = excluded.updated_at`;
    const removeSql =
      'DELETE FROM health_workouts WHERE person_id = ? AND uuid = ?';
    for (const w of workouts) {
      await runSql(tx, upsertSql, [
        personId,
        w.uuid,
        w.date,
        w.start,
        w.end,
        w.activityType,
        w.activityName,
        w.durationSec,
        w.kcal ?? null,
        w.distanceM ?? null,
        w.avgHr ?? null,
        w.maxHr ?? null,
        w.minHr ?? null,
        w.elevationM ?? null,
        w.stepCount ?? null,
        w.swimStrokes ?? null,
        w.indoor === undefined || w.indoor === null ? null : w.indoor ? 1 : 0,
        w.sourceName,
        w.sourceBundle,
        w.device,
        JSON.stringify(w.metadata ?? {}),
      ]);
    }
    let removed = 0;
    for (const id of deleted) {
      removed += (await runSql(tx, removeSql, [personId, id])).changes;
    }

    return { upserted: workouts.length, deleted: removed };
  });

interface WeightRow {
  date: string;
  start_at: string;
  value: number;
  source_name: string;
}

/** Every Health weight reading in [from, to], oldest first. */
export const healthWeights = async (
  client: Executor,
  personId: string,
  from: string,
  to: string,
): Promise<WeightRow[]> =>
  queryAll<WeightRow>(
    client,
    `SELECT date, start_at, value, source_name FROM health_samples
       WHERE person_id = ? AND type = 'weight' AND date BETWEEN ? AND ?
       ORDER BY start_at`,
    [personId, from, to],
  );

export interface IHealthNutritionDay {
  date: string;
  kcal: number | null;
  protein: number | null;
  fat: number | null;
  carbs: number | null;
  sources: string;
}

/** Nutrition totals per day logged in other apps (Health samples). */
export const healthNutrition = async (
  client: Executor,
  personId: string,
  from: string,
  to: string,
): Promise<IHealthNutritionDay[]> =>
  (
    await queryAll<IHealthNutritionDay & { sources: string | null }>(
      client,
      `SELECT date,
         SUM(CASE WHEN type = 'kcal' THEN value END) AS kcal,
         SUM(CASE WHEN type = 'protein' THEN value END) AS protein,
         SUM(CASE WHEN type = 'fat' THEN value END) AS fat,
         SUM(CASE WHEN type = 'carbs' THEN value END) AS carbs,
         group_concat(DISTINCT source_name) AS sources
       FROM health_samples
       WHERE person_id = ? AND type IN ('kcal', 'protein', 'fat', 'carbs')
         AND date BETWEEN ? AND ?
       GROUP BY date ORDER BY date`,
      [personId, from, to],
    )
  ).map((r) => ({ ...r, sources: r.sources ?? '' }));

export const healthStepsHours = async (
  client: Executor,
  personId: string,
  from: string,
  to: string,
): Promise<IHealthStepsHour[]> =>
  queryAll<IHealthStepsHour>(
    client,
    `SELECT date, hour, steps FROM health_steps
       WHERE person_id = ? AND date BETWEEN ? AND ? ORDER BY date, hour`,
    [personId, from, to],
  );

export const healthStepsDaily = async (
  client: Executor,
  personId: string,
  from: string,
  to: string,
): Promise<{ date: string; steps: number }[]> =>
  queryAll<{ date: string; steps: number }>(
    client,
    `SELECT date, SUM(steps) AS steps FROM health_steps
       WHERE person_id = ? AND date BETWEEN ? AND ? GROUP BY date ORDER BY date`,
    [personId, from, to],
  );

interface WorkoutRow {
  uuid: string;
  date: string;
  start_at: string;
  end_at: string;
  activity_type: number;
  activity_name: string;
  duration_sec: number;
  kcal: number | null;
  distance_m: number | null;
  avg_hr: number | null;
  max_hr: number | null;
  min_hr: number | null;
  elevation_m: number | null;
  step_count: number | null;
  swim_strokes: number | null;
  indoor: number | null;
  source_name: string;
  device: string;
}

export const listHealthWorkouts = async (
  client: Executor,
  personId: string,
  from: string,
  to: string,
): Promise<IHealthWorkout[]> =>
  (
    await queryAll<WorkoutRow>(
      client,
      `SELECT uuid, date, start_at, end_at, activity_type, activity_name, duration_sec, kcal,
           distance_m, avg_hr, max_hr, min_hr, elevation_m, step_count, swim_strokes, indoor,
           source_name, device
         FROM health_workouts
         WHERE person_id = ? AND date BETWEEN ? AND ?
         ORDER BY start_at DESC`,
      [personId, from, to],
    )
  ).map((r) => ({
    uuid: r.uuid,
    date: r.date,
    start: r.start_at,
    end: r.end_at,
    activityType: r.activity_type,
    activityName: r.activity_name,
    durationSec: r.duration_sec,
    kcal: r.kcal,
    distanceM: r.distance_m,
    avgHr: r.avg_hr,
    maxHr: r.max_hr,
    minHr: r.min_hr,
    elevationM: r.elevation_m,
    stepCount: r.step_count,
    swimStrokes: r.swim_strokes,
    indoor: r.indoor === null ? null : r.indoor === 1,
    sourceName: r.source_name,
    device: r.device,
  }));

/** Per-day Health totals for the app's lists (steps, nutrition, weights, workouts). */
export const listHealthDays = async (
  client: Executor,
  personId: string,
  from: string,
  to: string,
): Promise<IHealthDay[]> => {
  const days = new Map<string, IHealthDay>();
  const day = (date: string): IHealthDay => {
    let item = days.get(date);
    if (!item) {
      item = {
        date,
        steps: null,
        kcal: null,
        protein: null,
        fat: null,
        carbs: null,
        weights: [],
        workouts: 0,
      };
      days.set(date, item);
    }

    return item;
  };
  for (const row of await healthStepsDaily(client, personId, from, to)) {
    day(row.date).steps = row.steps;
  }
  for (const row of await healthNutrition(client, personId, from, to)) {
    Object.assign(day(row.date), {
      kcal: row.kcal,
      protein: row.protein,
      fat: row.fat,
      carbs: row.carbs,
    });
  }
  for (const row of await healthWeights(client, personId, from, to)) {
    day(row.date).weights.push({
      value: row.value,
      at: row.start_at,
      sourceName: row.source_name,
    });
  }
  const counts = await queryAll<{ date: string; n: number }>(
    client,
    `SELECT date, COUNT(*) AS n FROM health_workouts
       WHERE person_id = ? AND date BETWEEN ? AND ? GROUP BY date`,
    [personId, from, to],
  );
  for (const row of counts) {
    day(row.date).workouts = Number(row.n);
  }

  return [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
};

/** PreWorkout workouts the app mirrors to Health (duration only). */
export const listExportWorkouts = async (
  client: Executor,
  personId: string,
  from: string | null,
): Promise<IHealthExportWorkout[]> =>
  (
    await queryAll<{
      id: string;
      date: string;
      title: string;
      duration_min: number | null;
      created_at: string;
      updated_at: string;
    }>(
      client,
      `SELECT id, date, title, duration_min, created_at, updated_at
         FROM workout_sessions
         WHERE person_id = ? AND (? IS NULL OR date >= ?)
         ORDER BY date DESC, created_at DESC`,
      [personId, from, from],
    )
  ).map((r) => ({
    id: r.id,
    date: r.date,
    title: r.title,
    durationMin: r.duration_min,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));

/** ETag stamp of the Health tables of one person. */
export const healthStamp = async (
  client: Executor,
  personId: string,
): Promise<string> => {
  const row = (await queryOne<{ stamp: string }>(
    client,
    `SELECT
         (SELECT COUNT(*) || ':' || IFNULL(MAX(updated_at), '') FROM health_samples WHERE person_id = ?) || '|' ||
         (SELECT COUNT(*) || ':' || IFNULL(MAX(updated_at), '') FROM health_steps WHERE person_id = ?) || '|' ||
         (SELECT COUNT(*) || ':' || IFNULL(MAX(updated_at), '') FROM health_workouts WHERE person_id = ?) AS stamp`,
    [personId, personId, personId],
  ))!;

  return `"h:${row.stamp}"`;
};
