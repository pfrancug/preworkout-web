/**
 * Code-computed statistics of one person:
 *   GET /api/people/:personId/analytics/summary?days=28[&from&to]
 *   GET /api/people/:personId/analytics/exercises?days=28[&from&to]
 *   GET /api/people/:personId/analytics/cycle?from&to
 *   GET/PUT /api/people/:personId/goals   daily kcal / macro goal
 */
import type { DB } from '../db.ts';
import type { Context, Hono } from 'hono';

import { z } from 'zod';

import { getGoal, goalHistory, saveGoal } from '../analytics/goals.ts';
import {
  analyticsSummary,
  cycleReport,
  exerciseProgress,
  resolveRange,
} from '../analytics/index.ts';

const goalValue = z.number().positive().max(20_000).nullable();

const goalSchema = z.object({
  kcal: goalValue,
  protein: goalValue,
  fat: goalValue,
  carbs: goalValue,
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

  person.get('/goals', (c) => c.json(getGoal(db, c.get('personId'))));

  person.get('/goals/history', (c) =>
    c.json(goalHistory(db, c.get('personId'))),
  );

  person.put('/goals', async (c) => {
    const parsed = goalSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: 'Invalid goal' }, 400);
    }

    return c.json(saveGoal(db, c.get('personId'), parsed.data));
  });
};
