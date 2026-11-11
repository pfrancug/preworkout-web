/** Saved daily nutrition goal of a person and adherence to it (±10%). */
import type {
  IMacroAverages,
  INutritionGoal,
  INutritionGoalInput,
} from '../../shared/analytics.ts';
import type { DB } from '../db.ts';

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

export const getGoal = (db: DB, personId: string): INutritionGoal | null => {
  const row = db
    .prepare(
      'SELECT kcal, protein, fat, carbs, updated_at FROM nutrition_goals WHERE person_id = ?',
    )
    .get(personId) as GoalRow | undefined;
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

/** Saves the goal; an all-empty goal removes it. */
export const saveGoal = (
  db: DB,
  personId: string,
  input: INutritionGoalInput,
): INutritionGoal | null => {
  if (MACROS.every((k) => input[k] === null)) {
    db.prepare('DELETE FROM nutrition_goals WHERE person_id = ?').run(personId);

    return null;
  }
  db.prepare(
    `INSERT INTO nutrition_goals (person_id, kcal, protein, fat, carbs, updated_at)
     VALUES (@personId, @kcal, @protein, @fat, @carbs, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
     ON CONFLICT (person_id) DO UPDATE SET kcal = excluded.kcal, protein = excluded.protein,
       fat = excluded.fat, carbs = excluded.carbs, updated_at = excluded.updated_at`,
  ).run({ personId, ...input });

  return getGoal(db, personId);
};

type MacroRow = Record<(typeof MACROS)[number], number | null>;

/** % of logged days (kcal > 0) within ±10% of the goal, per value. */
export const withinGoalPct = (
  logged: MacroRow[],
  goal: INutritionGoalInput | null,
): IMacroAverages => {
  const pct = (key: (typeof MACROS)[number]): number | null => {
    const target = goal?.[key] ?? null;
    if (!target || logged.length === 0) {
      return null;
    }
    const hits = logged.filter((r) => {
      const v = r[key];

      return v !== null && Math.abs(v - target) <= target * GOAL_TOLERANCE;
    }).length;

    return Math.round((hits / logged.length) * 100);
  };

  return {
    kcal: pct('kcal'),
    protein: pct('protein'),
    fat: pct('fat'),
    carbs: pct('carbs'),
  };
};
