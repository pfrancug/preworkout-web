/**
 * Training REST API:
 *   /api/exercises                       exercise library (shared library + the account's own)
 *   /api/exercises/:id/aliases           PUT alternative names (validated, no collisions)
 *   /api/exercises/hidden                GET ids the account hid from the live picker
 *   /api/exercises/:id/hidden            PUT { hidden } hide / unhide for the account
 *   /api/people/:personId/plans          training plans
 *   /api/people/:personId/workouts       workout logs
 *   .../workouts/export                    compact Markdown download (temporary)
 *   …/workouts/:id/source, …/workout-sources/:id  quick log source records (GET only)
 */
import type { DB } from '../db.ts';
import type { Context, Hono } from 'hono';
import type { ZodType } from 'zod';

import { Hono as HonoApp } from 'hono';

import { PLANS_IN_USE } from '../../shared/features.ts';
import {
  exerciseAliasesSchema,
  exerciseHiddenSchema,
  exerciseInputSchema,
  planInputSchema,
  workoutInputSchema,
} from '../../shared/training.ts';
import { searchExerciseRows } from '../ai/knowledge.ts';
import {
  ifFresh,
  jsonWithEtag,
  workoutsStamp,
  workoutStamp,
} from '../http/etag.ts';
import * as exercisesRepo from '../training/exercises.ts';
import * as plansRepo from '../training/plans.ts';
import * as sourcesRepo from '../training/sources.ts';
import * as workoutsExport from '../training/workoutExport.ts';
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

export const createExerciseRoutes = (db: DB) => {
  const app = new HonoApp();

  app.get('/exercises', (c) => {
    const version = exercisesRepo.libraryVersion(db, c.get('userId'));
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

    return c.json(exercisesRepo.listExercises(db, c.get('userId')));
  });

  /** Delta sync: `?since=` + If-None-Match. 304 when the library version matches. */
  app.get('/exercises/sync', (c) => {
    const result = exercisesRepo.syncExercises(
      db,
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
  app.get('/exercises/search', (c) => {
    const limit = Math.min(
      MAX_SEARCH_LIMIT,
      Math.max(1, Number(c.req.query('limit')) || 20),
    );
    const rows = searchExerciseRows(
      db,
      c.req.query('q') ?? '',
      undefined,
      limit,
      c.get('userId'),
    );
    // Hide other accounts' custom exercises.
    const visible = exercisesRepo.visibleExerciseIds(
      db,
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
  app.get('/exercises/hidden', (c) =>
    c.json({ ids: exercisesRepo.listHiddenExerciseIds(db, c.get('userId')) }),
  );

  app.get('/exercises/:id', (c) => {
    const exercise = exercisesRepo.getExercise(
      db,
      c.req.param('id'),
      c.get('userId'),
    );

    return exercise
      ? c.json(exercise)
      : c.json({ error: 'Exercise not found' }, 404);
  });

  app.post('/exercises', async (c) => {
    const parsed = await parseBody(c, exerciseInputSchema);
    if ('response' in parsed) {
      return parsed.response;
    }
    const { prevExerciseId, nextExerciseId } = parsed.data;
    const missing = exercisesRepo.missingExerciseIds(
      db,
      c.get('userId'),
      [prevExerciseId, nextExerciseId].filter((id): id is string => !!id),
    );
    if (missing.length > 0) {
      return c.json({ error: `Unknown exercise: ${missing[0]}` }, 400);
    }

    const owner = exercisesRepo.findNameOwner(
      db,
      c.get('userId'),
      parsed.data.name,
    );
    if (owner?.asAlias) {
      return c.json(
        { error: `"${parsed.data.name}" is already an alias of ${owner.name}` },
        409,
      );
    }

    return c.json(
      exercisesRepo.createExercise(db, c.get('userId'), parsed.data),
      201,
    );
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
    const missing = exercisesRepo.missingExerciseIds(
      db,
      c.get('userId'),
      [prevExerciseId, nextExerciseId].filter((x): x is string => !!x),
    );
    if (missing.length > 0) {
      return c.json({ error: `Unknown exercise: ${missing[0]}` }, 400);
    }
    const owner = exercisesRepo.findNameOwner(
      db,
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
    const exercise = exercisesRepo.updateExercise(
      db,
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
    const result = exercisesRepo.setExerciseAliases(
      db,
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
    const ok = exercisesRepo.setExerciseHidden(
      db,
      c.req.param('id'),
      c.get('userId'),
      parsed.data.hidden,
    );

    return ok
      ? c.json({ id: c.req.param('id'), hidden: parsed.data.hidden })
      : c.json({ error: 'Exercise not found' }, 404);
  });

  app.delete('/exercises/:id', (c) => {
    const result = exercisesRepo.deleteExercise(
      db,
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

export const registerTrainingRoutes = (person: PersonApp, db: DB) => {
  // Training plans
  person.get('/plans', (c) =>
    c.json(plansRepo.listPlans(db, c.get('personId'))),
  );

  person.get('/plans/:planId', (c) => {
    const plan = plansRepo.getPlan(
      db,
      c.get('personId'),
      c.req.param('planId'),
    );

    return plan ? c.json(plan) : c.json({ error: 'Plan not found' }, 404);
  });

  const validatePlan = (
    userId: string,
    planId: string | null,
    data: Parameters<typeof plansRepo.createPlan>[2],
  ): string | null => {
    const missing = exercisesRepo.missingExerciseIds(
      db,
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
    if (plansRepo.foreignPlanItemIds(db, planId, data).length > 0) {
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
    const error = validatePlan(c.get('userId'), null, parsed.data);
    if (error) {
      return c.json({ error }, 400);
    }

    return c.json(
      plansRepo.createPlan(db, c.get('personId'), parsed.data),
      201,
    );
  });

  person.put('/plans/:planId', async (c) => {
    const parsed = await parseBody(c, planInputSchema);
    if ('response' in parsed) {
      return parsed.response;
    }
    const planId = c.req.param('planId');
    const error = validatePlan(c.get('userId'), planId, parsed.data);
    if (error) {
      return c.json({ error }, 400);
    }
    const plan = plansRepo.updatePlan(
      db,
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
    const ok = plansRepo.setPlanActive(
      db,
      c.get('personId'),
      c.req.param('planId'),
      active,
    );

    return ok ? c.body(null, 204) : c.json({ error: 'Plan not found' }, 404);
  });

  person.delete('/plans/:planId', (c) =>
    plansRepo.deletePlan(db, c.get('personId'), c.req.param('planId'))
      ? c.body(null, 204)
      : c.json({ error: 'Plan not found' }, 404),
  );

  // Workout logs
  person.get('/workouts/export', (c) => {
    const from = c.req.query('from') ?? null;
    const to = c.req.query('to') ?? null;
    if ((from && !DATE_RE.test(from)) || (to && !DATE_RE.test(to))) {
      return c.json({ error: 'Invalid date range' }, 400);
    }
    const markdown = workoutsExport.exportWorkoutsMarkdown(
      db,
      c.get('personId'),
      from,
      to,
    );
    const filename = workoutsExport.exportFilename();
    c.header('Content-Type', 'text/markdown; charset=utf-8');
    c.header('Content-Disposition', `attachment; filename="${filename}"`);
    c.header('Cache-Control', 'no-store');

    return c.body(markdown);
  });

  person.get('/workouts', (c) => {
    const from = c.req.query('from') ?? null;
    const to = c.req.query('to') ?? null;
    if ((from && !DATE_RE.test(from)) || (to && !DATE_RE.test(to))) {
      return c.json({ error: 'Invalid date range' }, 400);
    }

    const personId = c.get('personId');

    return jsonWithEtag(c, workoutsStamp(db, personId, from, to), () =>
      workoutsRepo.listWorkouts(db, personId, from, to),
    );
  });

  person.get('/workouts/:workoutId', (c) => {
    const personId = c.get('personId');
    const workoutId = c.req.param('workoutId');
    const etag = workoutStamp(db, personId, workoutId);
    if (!etag) {
      return c.json({ error: 'Workout not found' }, 404);
    }
    const fresh = ifFresh(c, etag);
    if (fresh) {
      return fresh;
    }
    const workout = workoutsRepo.getWorkout(db, personId, workoutId);

    return workout
      ? c.json(workout)
      : c.json({ error: 'Workout not found' }, 404);
  });

  // Quick log source records: read only (created by the quick log, linked on
  // the first save, deleted with the workout)
  person.get('/workouts/:workoutId/source', (c) => {
    const source = sourcesRepo.getSourceOfWorkout(
      db,
      c.get('personId'),
      c.req.param('workoutId'),
    );

    return source ? c.json(source) : c.json({ error: 'No source' }, 404);
  });

  person.get('/workout-sources/:sourceId', (c) => {
    const source = sourcesRepo.getWorkoutSource(
      db,
      c.get('personId'),
      c.req.param('sourceId'),
    );

    return source ? c.json(source) : c.json({ error: 'No source' }, 404);
  });

  const validateWorkout = (
    userId: string,
    personId: string,
    data: Parameters<typeof workoutsRepo.createWorkout>[2],
  ): string | null => {
    const missing = exercisesRepo.missingExerciseIds(
      db,
      userId,
      data.exercises.flatMap((e) => [e.exerciseId, ...e.sequence]),
    );
    if (missing.length > 0) {
      return `Unknown exercise: ${missing[0]}`;
    }
    if (!PLANS_IN_USE) {
      // Plans are TODO: workouts are not linked to plan days for now.
      data.planDayId = null;
    }
    if (
      data.planDayId &&
      !plansRepo.planDayBelongsTo(db, personId, data.planDayId)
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
    const error = validateWorkout(
      c.get('userId'),
      c.get('personId'),
      parsed.data,
    );
    if (error) {
      return c.json({ error }, 400);
    }

    return c.json(
      workoutsRepo.createWorkout(db, c.get('personId'), parsed.data),
      201,
    );
  });

  person.put('/workouts/:workoutId', async (c) => {
    const parsed = await parseBody(c, workoutInputSchema);
    if ('response' in parsed) {
      return parsed.response;
    }
    const error = validateWorkout(
      c.get('userId'),
      c.get('personId'),
      parsed.data,
    );
    if (error) {
      return c.json({ error }, 400);
    }
    const workout = workoutsRepo.updateWorkout(
      db,
      c.get('personId'),
      c.req.param('workoutId'),
      parsed.data,
    );

    const etag = workoutStamp(db, c.get('personId'), c.req.param('workoutId'));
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

  person.delete('/workouts/:workoutId', (c) =>
    workoutsRepo.deleteWorkout(db, c.get('personId'), c.req.param('workoutId'))
      ? c.body(null, 204)
      : c.json({ error: 'Workout not found' }, 404),
  );
};
