/**
 * Code-computed statistics of one person:
 *   GET /api/people/:personId/analytics/summary?days=28[&from&to]
 *   GET /api/people/:personId/analytics/exercises?days=28[&from&to]
 *   GET /api/people/:personId/analytics/cycle?from&to
 */
import type { DB } from '../db.ts';
import type { Context, Hono } from 'hono';

import {
  analyticsSummary,
  cycleReport,
  exerciseProgress,
  resolveRange,
} from '../analytics/index.ts';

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
};
