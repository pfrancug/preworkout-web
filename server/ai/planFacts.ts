/** Code-computed facts about a training plan: adherence and targets vs results. */
import type { IDateRange, IExerciseBest } from '../../shared/analytics.ts';
import type { IPlanExercise, ITrainingPlan } from '../../shared/training.ts';
import type { Executor } from '../sql.ts';

import { round } from '../analytics/dates.ts';
import { exerciseProgress } from '../analytics/exercises.ts';
import { queryAll, queryOne } from '../sql.ts';
import { getPlan, listPlans } from '../training/plans.ts';

export const activePlan = async (
  client: Executor,
  personId: string,
): Promise<ITrainingPlan | null> => {
  const summary = (await listPlans(client, personId)).find((p) => p.isActive);

  return summary ? await getPlan(client, personId, summary.id) : null;
};

/** Planned sessions per week: repeating days + week-specific days spread over the weeks. */
const plannedPerWeek = (plan: ITrainingPlan): number => {
  const repeating = plan.days.filter((d) => d.week === null).length;
  const specific = plan.days.filter((d) => d.week !== null);
  const weeks = plan.weeks ?? (new Set(specific.map((d) => d.week)).size || 1);

  return repeating + specific.length / weeks;
};

export const planAdherence = async (
  client: Executor,
  personId: string,
  plan: ITrainingPlan,
  range: IDateRange,
) => {
  const dayIds = plan.days.map((d) => d.id);
  const done = dayIds.length
    ? (await queryOne<{ n: number }>(
        client,
        `SELECT COUNT(*) AS n FROM workout_sessions
             WHERE person_id = ? AND date BETWEEN ? AND ?
               AND plan_day_id IN (${dayIds.map(() => '?').join(', ')})`,
        [personId, range.from, range.to, ...dayIds],
      ))!.n
    : 0;
  const perWeek = plannedPerWeek(plan);
  const expected = Math.round((perWeek * range.days) / 7);

  return {
    plannedPerWeek: round(perWeek, 1),
    expectedSessions: expected,
    doneSessions: done,
    adherencePct: expected > 0 ? Math.round((done / expected) * 100) : null,
  };
};

const span = (min: number | null, max: number | null, unit = '') =>
  min === null && max === null
    ? null
    : min === max || max === null
      ? `${min}${unit}`
      : min === null
        ? `${max}${unit}`
        : `${min}-${max}${unit}`;

/** "3x8-12 +5kg RPE 8" from the plan targets. */
export const targetText = (e: IPlanExercise): string =>
  [
    [e.targetSets, span(e.targetRepsMin, e.targetRepsMax)]
      .filter((v) => v !== null)
      .join('x'),
    span(e.targetHoldMin, e.targetHoldMax, 's'),
    e.targetWeightKg ? `+${e.targetWeightKg}kg` : null,
    e.targetRpe !== null ? `RPE ${e.targetRpe}` : null,
  ]
    .filter(Boolean)
    .join(' ');

const compactBest = (b: IExerciseBest | null) =>
  b && {
    maxReps: b.maxReps,
    maxHoldSeconds: b.maxHoldSeconds,
    maxWeightKg: b.maxWeightKg,
    sets: b.sets,
    sessions: b.sessions,
  };

export const exerciseNames = async (
  client: Executor,
  ids: string[],
): Promise<Map<string, string>> => {
  if (ids.length === 0) {
    return new Map();
  }
  const rows = await queryAll<{ id: string; name: string }>(
    client,
    `SELECT id, name FROM exercises WHERE id IN (${ids.map(() => '?').join(', ')})`,
    ids,
  );

  return new Map(rows.map((r) => [r.id, r.name]));
};

/** Every plan exercise with its target and the best working set in the range. */
export const planTargetsVsResults = async (
  client: Executor,
  personId: string,
  plan: ITrainingPlan,
  range: IDateRange,
) => {
  const ids = [
    ...new Set(plan.days.flatMap((d) => d.exercises.map((e) => e.exerciseId))),
  ];
  const names = await exerciseNames(client, ids);
  const progress = new Map(
    (await exerciseProgress(client, personId, range, { exerciseIds: ids })).map(
      (p) => [p.exerciseId, p],
    ),
  );

  return plan.days.map((d) => ({
    day: d.name,
    week: d.week,
    exercises: d.exercises.map((e) => {
      const p = progress.get(e.exerciseId);

      return {
        exercise: names.get(e.exerciseId) ?? e.exerciseId,
        variant: e.variant,
        target: targetText(e) || null,
        progressionTarget: e.progressionTarget || null,
        best: compactBest(p?.current ?? null),
        previousBest: compactBest(p?.previous ?? null),
      };
    }),
  }));
};
