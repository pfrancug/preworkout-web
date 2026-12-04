/**
 * Code-computed statistics of one person:
 *   GET /api/people/:personId/analytics/summary?days=28[&from&to]
 *   GET /api/people/:personId/analytics/exercises?days=28[&from&to]
 *   GET /api/people/:personId/analytics/cycle?from&to
 *   GET /api/people/:personId/analytics/muscles?from&to&metric&modalities
 *   GET/PUT /api/people/:personId/goals   daily kcal / macro goal
 */
import type { MuscleMetric } from '../../shared/analytics.ts';
import type { DB } from '../db.ts';
import type { Context, Hono } from 'hono';

import { z } from 'zod';

import { LIMITS } from '../../shared/limits.ts';
import { EXERCISE_MODALITIES } from '../../shared/training.ts';
import {
  deleteGoalHistory,
  getGoal,
  goalHistory,
  saveGoal,
} from '../analytics/goals.ts';
import {
  analyticsSummary,
  cycleReport,
  exerciseProgress,
  muscleBalance,
  resolveRange,
} from '../analytics/index.ts';
import { goalHistoryStamp, goalStamp, jsonWithEtag } from '../http/etag.ts';

const goalValue = z.number().positive().max(LIMITS.goalKcal.max).nullable();
const macroValue = z
  .number()
  .positive()
  .max(LIMITS.goalMacroGrams.max)
  .nullable();

const goalSchema = z.object({
  kcal: goalValue,
  protein: macroValue,
  fat: macroValue,
  carbs: macroValue,
});

type PersonApp = Hono<{ Variables: { personId: string } }>;

const rangeFromQuery = (c: Context) => {
  const days = Number(c.req.query('days'));

  return resolveRange({
    from: c.req.query('from') ?? null,
    to: c.req.query('to') ?? null,
    days: Number.isFinite(days) && days > 0 ? days : null,
  });
};

export const registerAnalyticsRoutes = (person: PersonApp, db: DB) => {
  person.get('/analytics/summary', (c) =>
    c.json(analyticsSummary(db, c.get('personId'), rangeFromQuery(c))),
  );

  person.get('/analytics/exercises', (c) => {
    const range = rangeFromQuery(c);

    return c.json({
      range,
      exercises: exerciseProgress(db, c.get('personId'), range),
    });
  });

  person.get('/analytics/cycle', (c) =>
    c.json(cycleReport(db, c.get('personId'), rangeFromQuery(c))),
  );

  person.get('/analytics/muscles', (c) => {
    const range = rangeFromQuery(c);
    const metricRaw = c.req.query('metric') ?? 'sets';
    const metric: MuscleMetric = (
      ['sets', 'days', 'reps', 'volume'] as const
    ).includes(metricRaw as MuscleMetric)
      ? (metricRaw as MuscleMetric)
      : 'sets';
    const allowed = new Set<string>(EXERCISE_MODALITIES);
    const rawModalities = c.req.query('modalities') ?? 'calisthenics,gym';
    const modalities = rawModalities
      .split(',')
      .map((item) => item.trim())
      .filter((item): item is (typeof EXERCISE_MODALITIES)[number] =>
        allowed.has(item),
      );

    return c.json(
      muscleBalance(db, c.get('personId'), range, metric, modalities),
    );
  });

  person.get('/goals', (c) => {
    const personId = c.get('personId');

    return jsonWithEtag(c, goalStamp(db, personId), () =>
      getGoal(db, personId),
    );
  });

  person.get('/goals/history', (c) => {
    const personId = c.get('personId');

    return jsonWithEtag(c, goalHistoryStamp(db, personId), () =>
      goalHistory(db, personId),
    );
  });

  // Goal history is not key data: old versions can be deleted (one or all).
  person.delete('/goals/history', (c) =>
    c.json({ deleted: deleteGoalHistory(db, c.get('personId'), null) }),
  );

  person.delete('/goals/history/:validFrom', (c) => {
    const validFrom = c.req.param('validFrom');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(validFrom)) {
      return c.json({ error: 'Invalid date' }, 400);
    }

    return c.json({
      deleted: deleteGoalHistory(db, c.get('personId'), validFrom),
    });
  });

  person.put('/goals', async (c) => {
    const parsed = goalSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: 'Invalid goal' }, 400);
    }

    return c.json(saveGoal(db, c.get('personId'), parsed.data));
  });
};
