/**
 * Apple Health sync API (iOS app), all under /api/people/:personId/health:
 *   PUT samples   { samples, deleted }   weight + nutrition samples from other apps
 *   PUT steps     { days }               hourly step counts, whole days replaced
 *   PUT workouts  { workouts, deleted }  workouts recorded by other apps
 *   GET days?from&to                     per-day totals (steps, nutrition, weights, workouts)
 *   GET steps?from&to                    hourly steps
 *   GET workouts?from&to                 Health workouts with all their data
 *   GET export-workouts?from             PreWorkout workouts to mirror to Health
 * Writes are idempotent upserts keyed by HealthKit UUID, so a batch re-sent
 * after an interrupted sync is harmless.
 */
import type { Client } from '@libsql/client';
import type { Context, Hono } from 'hono';
import type { ZodType } from 'zod';

import {
  healthSamplesBatchSchema,
  healthStepsBatchSchema,
  healthWorkoutsBatchSchema,
} from '../../shared/health.ts';
import { addDays, isDate, todayKey } from '../analytics/dates.ts';
import * as healthRepo from '../health/repository.ts';
import { ifFresh } from '../http/etag.ts';
import {
  isTransientDbError,
  retryIfBusy,
  TRANSIENT_DB_MESSAGE,
} from '../sqliteErrors.ts';

type PersonApp = Hono<{ Variables: { personId: string } }>;

const parseBody = async <T>(
  c: Context,
  schema: ZodType<T>,
): Promise<{ data: T } | { response: Response }> => {
  const body: unknown = await c.req.json().catch(() => undefined);
  const result = schema.safeParse(body);
  if (!result.success) {
    const issue = result.error.issues[0];
    const where = issue?.path.join('.') || 'body';

    return {
      response: c.json(
        { error: `Invalid ${where}: ${issue?.message ?? 'invalid'}` },
        400,
      ),
    };
  }

  return { data: result.data };
};

/** `from` / `to` query (default: the last `days` days up to today). */
const rangeOf = (c: Context, days: number): { from: string; to: string } => {
  const toParam = c.req.query('to');
  const fromParam = c.req.query('from');
  const to = isDate(toParam) ? toParam : addDays(todayKey(), 1);
  const from = isDate(fromParam) ? fromParam : addDays(to, -days);

  return { from, to };
};

const write = async <T>(
  c: Context,
  run: () => Promise<T>,
): Promise<Response> => {
  try {
    return c.json(await retryIfBusy(async () => run()));
  } catch (error) {
    if (isTransientDbError(error)) {
      c.header('Retry-After', '1');

      return c.json({ error: TRANSIENT_DB_MESSAGE }, 503);
    }
    throw error;
  }
};

export const registerHealthRoutes = (person: PersonApp, client: Client) => {
  person.put('/health/samples', async (c) => {
    const parsed = await parseBody(c, healthSamplesBatchSchema);
    if ('response' in parsed) {
      return parsed.response;
    }
    const { samples, deleted } = parsed.data;

    return write(c, () =>
      healthRepo.upsertHealthSamples(
        client,
        c.get('personId'),
        samples,
        deleted,
      ),
    );
  });

  person.put('/health/steps', async (c) => {
    const parsed = await parseBody(c, healthStepsBatchSchema);
    if ('response' in parsed) {
      return parsed.response;
    }

    return write(c, async () => ({
      days: await healthRepo.replaceHealthSteps(
        client,
        c.get('personId'),
        parsed.data.days,
      ),
    }));
  });

  person.put('/health/workouts', async (c) => {
    const parsed = await parseBody(c, healthWorkoutsBatchSchema);
    if ('response' in parsed) {
      return parsed.response;
    }
    const { workouts, deleted } = parsed.data;

    return write(c, () =>
      healthRepo.upsertHealthWorkouts(
        client,
        c.get('personId'),
        workouts,
        deleted,
      ),
    );
  });

  person.get('/health/days', async (c) => {
    const personId = c.get('personId');
    const { from, to } = rangeOf(c, 120);
    const fresh = ifFresh(
      c,
      (await healthRepo.healthStamp(client, personId)).replace(
        /"$/,
        `:${from}:${to}"`,
      ),
    );

    return (
      fresh ??
      c.json(await healthRepo.listHealthDays(client, personId, from, to))
    );
  });

  person.get('/health/steps', async (c) => {
    const personId = c.get('personId');
    const { from, to } = rangeOf(c, 30);
    const fresh = ifFresh(
      c,
      (await healthRepo.healthStamp(client, personId)).replace(
        /"$/,
        `:${from}:${to}"`,
      ),
    );

    return (
      fresh ??
      c.json(await healthRepo.healthStepsHours(client, personId, from, to))
    );
  });

  person.get('/health/workouts', async (c) => {
    const personId = c.get('personId');
    const { from, to } = rangeOf(c, 3650);
    const fresh = ifFresh(
      c,
      (await healthRepo.healthStamp(client, personId)).replace(
        /"$/,
        `:${from}:${to}"`,
      ),
    );

    return (
      fresh ??
      c.json(await healthRepo.listHealthWorkouts(client, personId, from, to))
    );
  });

  person.get('/health/export-workouts', async (c) => {
    const from = c.req.query('from');

    return c.json(
      await healthRepo.listExportWorkouts(
        client,
        c.get('personId'),
        isDate(from) ? from : null,
      ),
    );
  });
};
