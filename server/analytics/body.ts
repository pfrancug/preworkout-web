/** Weight trend and nutrition stats from the diary (deterministic). */
import type {
  IDateRange,
  INutritionSummary,
  IWeightTrend,
} from '../../shared/analytics.ts';
import type { Executor } from '../sql.ts';

import { queryAll, queryOne } from '../sql.ts';
import { addDays, diffDays, mean, round } from './dates.ts';
import { getGoal, goalChangesIn, goalHistory, withinGoalPct } from './goals.ts';

interface DiaryRow {
  date: string;
  weight: number | null;
  kcal: number | null;
  protein: number | null;
  fat: number | null;
  carbs: number | null;
  completed: number;
}

/** One row per date (the last one wins if a date was logged twice). */
export const diaryRows = async (
  client: Executor,
  personId: string,
  range: IDateRange,
): Promise<DiaryRow[]> => {
  const rows = await queryAll<DiaryRow>(
    client,
    `SELECT date, weight, kcal, protein, fat, carbs, completed FROM diary_entries
       WHERE person_id = ? AND date BETWEEN ? AND ? AND deleted_at IS NULL
       ORDER BY date, id`,
    [personId, range.from, range.to],
  );
  const byDate = new Map(rows.map((r) => [r.date, r]));

  return [...byDate.values()];
};

const positive = (v: number | null): v is number => v !== null && v > 0;

/** Latest positive weight on or before `to` (also outside the range). */
export const latestWeight = async (
  client: Executor,
  personId: string,
  to: string,
): Promise<{ date: string; weight: number } | null> =>
  (await queryOne<{ date: string; weight: number }>(
    client,
    `SELECT date, weight FROM diary_entries
       WHERE person_id = ? AND date <= ? AND weight > 0 AND deleted_at IS NULL
       ORDER BY date DESC, id DESC LIMIT 1`,
    [personId, to],
  )) ?? null;

/** Least-squares slope of weight over days, as kg per week. */
const slopePerWeek = (points: { x: number; y: number }[]): number | null => {
  if (points.length < 3) {
    return null;
  }
  const mx = mean(points.map((p) => p.x)) ?? 0;
  const my = mean(points.map((p) => p.y)) ?? 0;
  let num = 0;
  let den = 0;
  for (const p of points) {
    num += (p.x - mx) * (p.y - my);
    den += (p.x - mx) ** 2;
  }

  return den === 0 ? null : (num / den) * 7;
};

export const weightTrend = async (
  client: Executor,
  personId: string,
  range: IDateRange,
): Promise<IWeightTrend> => {
  const rows = (await diaryRows(client, personId, range)).filter((r) =>
    positive(r.weight),
  ) as (DiaryRow & { weight: number })[];
  const last7From = addDays(range.to, -6);
  const prev7From = addDays(range.to, -13);
  const weights = rows.map((r) => r.weight);

  return {
    entries: rows.length,
    latest: await latestWeight(client, personId, range.to),
    avg7: round(
      mean(rows.filter((r) => r.date >= last7From).map((r) => r.weight)),
    ),
    avgPrev7: round(
      mean(
        rows
          .filter((r) => r.date >= prev7From && r.date < last7From)
          .map((r) => r.weight),
      ),
    ),
    ratePerWeek: round(
      slopePerWeek(
        rows.map((r) => ({ x: diffDays(range.from, r.date), y: r.weight })),
      ),
      2,
    ),
    change:
      rows.length >= 2 ? round(weights[weights.length - 1] - weights[0]) : null,
    min: weights.length ? Math.min(...weights) : null,
    max: weights.length ? Math.max(...weights) : null,
  };
};

export const nutritionSummary = async (
  client: Executor,
  personId: string,
  range: IDateRange,
): Promise<INutritionSummary> => {
  const rows = await diaryRows(client, personId, range);
  const logged = rows.filter((r) => positive(r.kcal));
  const avgOf = (key: 'kcal' | 'protein' | 'fat' | 'carbs') =>
    round(
      mean(logged.map((r) => r[key]).filter((v): v is number => v !== null)),
      0,
    );
  const protein = avgOf('protein');
  const weight =
    (await latestWeight(client, personId, range.to))?.weight ?? null;
  const goal = await getGoal(client, personId);
  const history = await goalHistory(client, personId);

  return {
    loggedDays: logged.length,
    adherencePct: Math.round((logged.length / range.days) * 100),
    avg: {
      kcal: avgOf('kcal'),
      protein,
      fat: avgOf('fat'),
      carbs: avgOf('carbs'),
    },
    proteinPerKg:
      protein !== null && weight ? round(protein / weight, 2) : null,
    completedDays: rows.filter((r) => r.completed === 1).length,
    goal,
    withinGoalPct: withinGoalPct(logged, goal, history),
    goalChanges: goalChangesIn(history, range.from, range.to),
  };
};
