/** Saved daily nutrition goal of a person and adherence to it (±10%). */
import type {
  IMacroAverages,
  INutritionGoal,
  INutritionGoalInput,
  INutritionGoalVersion,
} from '../../shared/analytics.ts';
import type { Executor } from '../sql.ts';
import type { Client } from '@libsql/client';

import { queryAll, queryOne, runSql, withWriteTx } from '../sql.ts';
import { todayKey } from './dates.ts';

/** A day counts as on target when the value is within ±10% of the goal. */
export const GOAL_TOLERANCE = 0.1;

const MACROS = ['kcal', 'protein', 'fat', 'carbs'] as const;

interface GoalRow {
  kcal: number | null;
  protein: number | null;
  fat: number | null;
  carbs: number | null;
  updated_at: string;
}

export const getGoal = async (
  client: Executor,
  personId: string,
): Promise<INutritionGoal | null> => {
  const row = await queryOne<GoalRow>(
    client,
    'SELECT kcal, protein, fat, carbs, updated_at FROM nutrition_goals WHERE person_id = ?',
    [personId],
  );
  if (!row) {
    return null;
  }

  return {
    kcal: row.kcal,
    protein: row.protein,
    fat: row.fat,
    carbs: row.carbs,
    updatedAt: row.updated_at,
  };
};

/** All saved versions of the goal, oldest first. */
export const goalHistory = async (
  client: Executor,
  personId: string,
): Promise<INutritionGoalVersion[]> =>
  queryAll<INutritionGoalVersion>(
    client,
    `SELECT valid_from AS validFrom, kcal, protein, fat, carbs
       FROM nutrition_goal_history WHERE person_id = ? ORDER BY valid_from`,
    [personId],
  );

/**
 * Deletes saved goal versions: one (`validFrom`) or, with null, all of them.
 * The current goal (nutrition_goals) is not touched; returns rows removed.
 */
export const deleteGoalHistory = async (
  client: Executor,
  personId: string,
  validFrom: string | null,
): Promise<number> =>
  validFrom
    ? (
        await runSql(
          client,
          'DELETE FROM nutrition_goal_history WHERE person_id = ? AND valid_from = ?',
          [personId, validFrom],
        )
      ).changes
    : (
        await runSql(
          client,
          'DELETE FROM nutrition_goal_history WHERE person_id = ?',
          [personId],
        )
      ).changes;

/** Records today's version (a second save on the same day replaces it). */
const recordVersion = async (
  exec: Executor,
  personId: string,
  input: INutritionGoalInput,
): Promise<void> => {
  await runSql(
    exec,
    `INSERT INTO nutrition_goal_history (person_id, valid_from, kcal, protein, fat, carbs)
     VALUES (@personId, @validFrom, @kcal, @protein, @fat, @carbs)
     ON CONFLICT (person_id, valid_from) DO UPDATE SET kcal = excluded.kcal,
       protein = excluded.protein, fat = excluded.fat, carbs = excluded.carbs`,
    { personId, validFrom: todayKey(), ...input },
  );
};

/** Saves the goal (and its version); an all-empty goal removes it. */
export const saveGoal = async (
  client: Client,
  personId: string,
  input: INutritionGoalInput,
): Promise<INutritionGoal | null> =>
  withWriteTx(client, async (tx) => {
    await recordVersion(tx, personId, input);
    if (MACROS.every((k) => input[k] === null)) {
      await runSql(tx, 'DELETE FROM nutrition_goals WHERE person_id = ?', [
        personId,
      ]);

      return null;
    }
    await upsertGoal(tx, personId, input);

    return await getGoal(tx, personId);
  });

const upsertGoal = async (
  exec: Executor,
  personId: string,
  input: INutritionGoalInput,
): Promise<void> => {
  await runSql(
    exec,
    `INSERT INTO nutrition_goals (person_id, kcal, protein, fat, carbs, updated_at)
     VALUES (@personId, @kcal, @protein, @fat, @carbs, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
     ON CONFLICT (person_id) DO UPDATE SET kcal = excluded.kcal, protein = excluded.protein,
       fat = excluded.fat, carbs = excluded.carbs, updated_at = excluded.updated_at`,
    { personId, ...input },
  );
};

type MacroRow = Record<(typeof MACROS)[number], number | null> & {
  date: string;
};

/**
 * Goal in force on a date: the last version starting on or before it; days
 * before the first version use the first one. Without history: the current goal.
 */
const goalOn = (
  history: INutritionGoalVersion[],
  current: INutritionGoalInput | null,
  date: string,
): INutritionGoalInput | null => {
  if (history.length === 0) {
    return current;
  }
  const version =
    history.filter((v) => v.validFrom <= date).at(-1) ?? history[0];

  return version ?? null;
};

/**
 * Goal changes starting inside (from, to]. The first version is not a change:
 * it also covers the days before it.
 */
export const goalChangesIn = (
  history: INutritionGoalVersion[],
  from: string,
  to: string,
): number =>
  history.slice(1).filter((v) => v.validFrom > from && v.validFrom <= to)
    .length;

/**
 * % of logged days (kcal > 0) within ±10% of the goal in force on that day,
 * per value; days without a target for the value are not counted.
 */
export const withinGoalPct = (
  logged: MacroRow[],
  current: INutritionGoalInput | null,
  history: INutritionGoalVersion[] = [],
): IMacroAverages => {
  const pct = (key: (typeof MACROS)[number]): number | null => {
    let days = 0;
    let hits = 0;
    for (const row of logged) {
      const target = goalOn(history, current, row.date)?.[key] ?? null;
      if (!target) {
        continue;
      }
      days += 1;
      const v = row[key];
      if (v !== null && Math.abs(v - target) <= target * GOAL_TOLERANCE) {
        hits += 1;
      }
    }

    return days === 0 ? null : Math.round((hits / days) * 100);
  };

  return {
    kcal: pct('kcal'),
    protein: pct('protein'),
    fat: pct('fat'),
    carbs: pct('carbs'),
  };
};
