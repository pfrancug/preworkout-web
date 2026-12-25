/**
 * Training REST API:
 *   /api/exercises                       exercise library (shared library + the account's own)
 *   /api/exercises/:id/aliases           PUT alternative names (validated, no collisions)
 *   /api/exercises/hidden                GET ids the account hid from the live picker
 *   /api/exercises/:id/hidden            PUT { hidden } hide / unhide for the account
 *   /api/people/:personId/plans          training plans
 *   /api/people/:personId/workouts       workout logs
 *   …/workouts/:id/source, …/workout-sources/:id  quick log source records (GET only)
 */
import type { Client } from '@libsql/client';
import type { Context, Hono } from 'hono';
import type { ZodType } from 'zod';

import { Hono as HonoApp } from 'hono';

import {
  exerciseAliasesSchema,
  exerciseCreateSchema,
  exerciseHiddenSchema,
  exerciseInputSchema,
  planInputSchema,
  workoutInputSchema,
} from '../../shared/training.ts';
import { searchExerciseRows } from '../ai/knowledge.ts';
import { ifFresh, workoutsStamp, workoutStamp } from '../http/etag.ts';
import * as exercisesRepo from '../training/exercises.ts';
import * as plansRepo from '../training/plans.ts';
import * as sourcesRepo from '../training/sources.ts';
import * as workoutsRepo from '../training/workouts.ts';

type PersonApp = Hono<{ Variables: { personId: string } }>;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Parse + validate a JSON body; returns the data or a 400 response. */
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

/** Library page asks for the whole ranked list (the library has ~1100 rows). */
const MAX_SEARCH_LIMIT = 2000;

export const createExerciseRoutes = (client: Client) => {
  const app = new HonoApp();

  app.get('/exercises', async (c) => {
    const version = await exercisesRepo.libraryVersion(client, c.get('userId'));
    c.header('ETag', version.etag);
    c.header('Cache-Control', 'private, must-revalidate');
    const match = c.req.header('If-None-Match');
    if (
      match &&
      match
        .split(',')
        .map((part) => part.trim())
        .includes(version.etag)
    ) {
      return c.body(null, 304);
    }

    return c.json(await exercisesRepo.listExercises(client, c.get('userId')));
  });

  /** Delta sync: `?since=` + If-None-Match. 304 when the library version matches. */
  app.get('/exercises/sync', async (c) => {
    const result = await exercisesRepo.syncExercises(
      client,
      c.get('userId'),
      c.req.query('since'),
      c.req.header('If-None-Match'),
    );
    if (result === 'not-modified') {
      return c.body(null, 304);
    }
    c.header('ETag', result.etag);
    c.header('Cache-Control', 'private, must-revalidate');

    return c.json(result);
  });

  /** Full-text search (FTS5): `?q=&limit=` -> ranked `{ id, name }[]`. */
  app.get('/exercises/search', async (c) => {
    const limit = Math.min(
      MAX_SEARCH_LIMIT,
      Math.max(1, Number(c.req.query('limit')) || 20),
    );
    const rows = await searchExerciseRows(
      client,
      c.req.query('q') ?? '',
      undefined,
      limit,
      c.get('userId'),
    );
    // Hide other accounts' custom exercises.
    const visible = await exercisesRepo.visibleExerciseIds(
      client,
      c.get('userId'),
      rows.map((r) => r.id),
    );

    return c.json(
      rows
        .filter((r) => visible.has(r.id))
        .map((r) => ({ id: r.id, name: r.name })),
    );
  });

  /** Exercises this account hid from the live workout picker. */
  app.get('/exercises/hidden', async (c) =>
    c.json({
      ids: await exercisesRepo.listHiddenExerciseIds(client, c.get('userId')),
    }),
  );

  app.get('/exercises/:id', async (c) => {
    const exercise = await exercisesRepo.getExercise(
      client,
      c.req.param('id'),
      c.get('userId'),
    );

    return exercise
      ? c.json(exercise)
      : c.json({ error: 'Exercise not found' }, 404);
  });

  app.post('/exercises', async (c) => {
    const parsed = await parseBody(c, exerciseCreateSchema);
    if ('response' in parsed) {
      return parsed.response;
    }
    const { clientId, ...input } = parsed.data;
    const idTaken = () => c.json({ error: 'clientId is already in use' }, 409);
    // A replayed create returns the stored exercise before any other check:
    // its name or links may have changed since the first attempt.
    if (clientId) {
      const existing = await exercisesRepo.findByClientId(
        client,
        c.get('userId'),
        clientId,
      );
      if (existing) {
        return existing === 'taken' ? idTaken() : c.json(existing);
      }
    }
    const { prevExerciseId, nextExerciseId } = input;
    const missing = await exercisesRepo.missingExerciseIds(
      client,
      c.get('userId'),
      [prevExerciseId, nextExerciseId].filter((id): id is string => !!id),
    );
    if (missing.length > 0) {
      return c.json({ error: `Unknown exercise: ${missing[0]}` }, 400);
    }

    const owner = await exercisesRepo.findNameOwner(
      client,
      c.get('userId'),
      input.name,
    );
    if (owner?.asAlias) {
      return c.json(
        { error: `"${input.name}" is already an alias of ${owner.name}` },
        409,
      );
    }
    const created = await exercisesRepo.createExercise(
      client,
      c.get('userId'),
      input,
      clientId,
    );

    return created === 'taken' ? idTaken() : c.json(created, 201);
  });

  app.put('/exercises/:id', async (c) => {
    const parsed = await parseBody(c, exerciseInputSchema);
    if ('response' in parsed) {
      return parsed.response;
    }
    const id = c.req.param('id');
    const { prevExerciseId, nextExerciseId } = parsed.data;
    if (prevExerciseId === id || nextExerciseId === id) {
      return c.json({ error: 'An exercise cannot link to itself' }, 400);
    }
    const missing = await exercisesRepo.missingExerciseIds(
      client,
      c.get('userId'),
      [prevExerciseId, nextExerciseId].filter((x): x is string => !!x),
    );
    if (missing.length > 0) {
      return c.json({ error: `Unknown exercise: ${missing[0]}` }, 400);
    }
    const owner = await exercisesRepo.findNameOwner(
      client,
      c.get('userId'),
      parsed.data.name,
      id,
    );
    if (owner?.asAlias) {
      return c.json(
        { error: `"${parsed.data.name}" is already an alias of ${owner.name}` },
        409,
      );
    }
    const exercise = await exercisesRepo.updateExercise(
      client,
      id,
      c.get('userId'),
      parsed.data,
    );

    return exercise
      ? c.json(exercise)
      : c.json({ error: 'Exercise not found' }, 404);
  });

  app.put('/exercises/:id/aliases', async (c) => {
    const parsed = await parseBody(c, exerciseAliasesSchema);
    if ('response' in parsed) {
      return parsed.response;
    }
    const result = await exercisesRepo.setExerciseAliases(
      client,
      c.req.param('id'),
      c.get('userId'),
      parsed.data.aliases,
    );

    return result.ok
      ? c.json(result.exercise)
      : c.json(
          {
            error: result.error,
            alias: result.alias,
            exercise: result.exercise,
          },
          result.status,
        );
  });

  app.put('/exercises/:id/hidden', async (c) => {
    const parsed = await parseBody(c, exerciseHiddenSchema);
    if ('response' in parsed) {
      return parsed.response;
    }
    const ok = await exercisesRepo.setExerciseHidden(
      client,
      c.req.param('id'),
      c.get('userId'),
      parsed.data.hidden,
    );

    return ok
      ? c.json({ id: c.req.param('id'), hidden: parsed.data.hidden })
      : c.json({ error: 'Exercise not found' }, 404);
  });

  app.delete('/exercises/:id', async (c) => {
    const result = await exercisesRepo.deleteExercise(
      client,
      c.req.param('id'),
      c.get('userId'),
    );
    switch (result) {
      case 'ok':
        return c.body(null, 204);
      case 'not_found':
        return c.json({ error: 'Exercise not found' }, 404);
      case 'not_custom':
        return c.json(
          { error: 'Library exercises cannot be deleted; archive them' },
          409,
        );
      default:
        return c.json(
          { error: 'Exercise is used in plans or workouts; archive it' },
          409,
        );
    }
  });

  return app;
};

export const registerTrainingRoutes = (person: PersonApp, client: Client) => {
  // Training plans
  person.get('/plans', async (c) =>
    c.json(await plansRepo.listPlans(client, c.get('personId'))),
  );

  person.get('/plans/:planId', async (c) => {
    const plan = await plansRepo.getPlan(
      client,
      c.get('personId'),
      c.req.param('planId'),
    );

    return plan ? c.json(plan) : c.json({ error: 'Plan not found' }, 404);
  });

  const validatePlan = async (
    userId: string,
    planId: string | null,
    data: Parameters<typeof plansRepo.createPlan>[2],
  ): Promise<string | null> => {
    const missing = await exercisesRepo.missingExerciseIds(
      client,
      userId,
      data.days.flatMap((d) => d.exercises.map((e) => e.exerciseId)),
    );
    if (missing.length > 0) {
      return `Unknown exercise: ${missing[0]}`;
    }
    const ids = data.days.flatMap((d) => [
      d.id,
      ...d.exercises.map((e) => e.id),
    ]);
    if (new Set(ids).size !== ids.length) {
      return 'Duplicate day / exercise ids';
    }
    if ((await plansRepo.foreignPlanItemIds(client, planId, data)).length > 0) {
      return 'Day / exercise ids belong to another plan';
    }
    if (data.startDate && data.endDate && data.endDate < data.startDate) {
      return 'End date is before start date';
    }

    return null;
  };

  person.post('/plans', async (c) => {
    const parsed = await parseBody(c, planInputSchema);
    if ('response' in parsed) {
      return parsed.response;
    }
    const error = await validatePlan(c.get('userId'), null, parsed.data);
    if (error) {
      return c.json({ error }, 400);
    }

    return c.json(
      await plansRepo.createPlan(client, c.get('personId'), parsed.data),
      201,
    );
  });

  person.put('/plans/:planId', async (c) => {
    const parsed = await parseBody(c, planInputSchema);
    if ('response' in parsed) {
      return parsed.response;
    }
    const planId = c.req.param('planId');
    const error = await validatePlan(c.get('userId'), planId, parsed.data);
    if (error) {
      return c.json({ error }, 400);
    }
    const plan = await plansRepo.updatePlan(
      client,
      c.get('personId'),
      planId,
      parsed.data,
    );

    return plan ? c.json(plan) : c.json({ error: 'Plan not found' }, 404);
  });

  person.post('/plans/:planId/activate', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      active?: unknown;
    };
    const active = body.active !== false;
    const ok = await plansRepo.setPlanActive(
      client,
      c.get('personId'),
      c.req.param('planId'),
      active,
    );

    return ok ? c.body(null, 204) : c.json({ error: 'Plan not found' }, 404);
  });

  person.delete('/plans/:planId', async (c) =>
    (await plansRepo.deletePlan(
      client,
      c.get('personId'),
      c.req.param('planId'),
    ))
      ? c.body(null, 204)
      : c.json({ error: 'Plan not found' }, 404),
  );

  // Workout logs
  person.get('/workouts', async (c) => {
    const from = c.req.query('from') ?? null;
    const to = c.req.query('to') ?? null;
    if ((from && !DATE_RE.test(from)) || (to && !DATE_RE.test(to))) {
      return c.json({ error: 'Invalid date range' }, 400);
    }

    const personId = c.get('personId');
    const fresh = ifFresh(c, await workoutsStamp(client, personId, from, to));
    if (fresh) {
      return fresh;
    }

    return c.json(await workoutsRepo.listWorkouts(client, personId, from, to));
  });

  person.get('/workouts/:workoutId', async (c) => {
    const personId = c.get('personId');
    const workoutId = c.req.param('workoutId');
    const etag = await workoutStamp(client, personId, workoutId);
    if (!etag) {
      return c.json({ error: 'Workout not found' }, 404);
    }
    const fresh = ifFresh(c, etag);
    if (fresh) {
      return fresh;
    }
    const workout = await workoutsRepo.getWorkout(client, personId, workoutId);

    return workout
      ? c.json(workout)
      : c.json({ error: 'Workout not found' }, 404);
  });

  // Quick log source records: read only (created by the quick log, linked on
  // the first save, deleted with the workout)
  person.get('/workouts/:workoutId/source', async (c) => {
    const source = await sourcesRepo.getSourceOfWorkout(
      client,
      c.get('personId'),
      c.req.param('workoutId'),
    );

    return source ? c.json(source) : c.json({ error: 'No source' }, 404);
  });

  person.get('/workout-sources/:sourceId', async (c) => {
    const source = await sourcesRepo.getWorkoutSource(
      client,
      c.get('personId'),
      c.req.param('sourceId'),
    );

    return source ? c.json(source) : c.json({ error: 'No source' }, 404);
  });

  const validateWorkout = async (
    userId: string,
    personId: string,
    data: Parameters<typeof workoutsRepo.createWorkout>[2],
  ): Promise<string | null> => {
    const missing = await exercisesRepo.missingExerciseIds(
      client,
      userId,
      data.exercises.flatMap((e) => [e.exerciseId, ...e.sequence]),
    );
    if (missing.length > 0) {
      return `Unknown exercise: ${missing[0]}`;
    }
    if (
      data.planDayId &&
      !(await plansRepo.planDayBelongsTo(client, personId, data.planDayId))
    ) {
      return 'Unknown plan day';
    }

    return null;
  };

  person.post('/workouts', async (c) => {
    const parsed = await parseBody(c, workoutInputSchema);
    if ('response' in parsed) {
      return parsed.response;
    }
    const error = await validateWorkout(
      c.get('userId'),
      c.get('personId'),
      parsed.data,
    );
    if (error) {
      return c.json({ error }, 400);
    }

    return c.json(
      await workoutsRepo.createWorkout(client, c.get('personId'), parsed.data),
      201,
    );
  });

  person.put('/workouts/:workoutId', async (c) => {
    const parsed = await parseBody(c, workoutInputSchema);
    if ('response' in parsed) {
      return parsed.response;
    }
    const error = await validateWorkout(
      c.get('userId'),
      c.get('personId'),
      parsed.data,
    );
    if (error) {
      return c.json({ error }, 400);
    }
    const workout = await workoutsRepo.updateWorkout(
      client,
      c.get('personId'),
      c.req.param('workoutId'),
      parsed.data,
    );

    const etag = await workoutStamp(
      client,
      c.get('personId'),
      c.req.param('workoutId'),
    );
    if (etag) {
      const fresh = ifFresh(c, etag);
      if (fresh) {
        return fresh;
      }
    }

    return workout
      ? c.json(workout)
      : c.json({ error: 'Workout not found' }, 404);
  });

  person.delete('/workouts/:workoutId', async (c) =>
    (await workoutsRepo.deleteWorkout(
      client,
      c.get('personId'),
      c.req.param('workoutId'),
    ))
      ? c.body(null, 204)
      : c.json({ error: 'Workout not found' }, 404),
  );
};
