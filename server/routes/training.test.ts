import type { Client } from '@libsql/client';

import { createClient } from '@libsql/client';
import { Hono } from 'hono';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';

import { PLANS_IN_USE } from '../../shared/features.ts';
import { migrate } from '../db.ts';
import { getWorkout } from '../training/workouts.ts';
import { registerTrainingRoutes } from './training.ts';

const PERSON_ID = 'owner';
const USER_ID = 'user-1';
const PLAN_DAY_ID = 'day1';

let client: Client | null = null;
let app: Hono<{ Variables: { personId: string; userId: string } }> | null =
  null;

const workoutPayload = (title: string) => ({
  id: 'workout-1',
  date: '2026-12-01',
  title,
  categoryId: null,
  calendarEntryId: null,
  planDayId: PLAN_DAY_ID,
  durationMin: 60,
  rpe: null,
  notes: '',
  exercises: [
    {
      id: 'workout-exercise-1',
      exerciseId: 'ex1',
      planExerciseId: null,
      variant: null,
      notes: '',
      groupId: null,
      sequence: [],
      kind: 'sets',
      sets: [
        {
          isWarmup: false,
          reps: 10,
          holdSeconds: null,
          weightKg: null,
          distanceM: null,
          durationSeconds: null,
          assistance: 'none',
          assistanceNote: '',
          rpe: null,
          rir: null,
          restSeconds: null,
          notes: '',
          attempts: null,
          steps: [],
        },
      ],
    },
  ],
});

const seed = async (db: Client): Promise<void> => {
  await db.execute({
    sql: "INSERT INTO exercises (id, name, category) VALUES ('ex1', 'Push-up', 'strength')",
  });
  await db.execute({
    sql: "INSERT INTO training_plans (id, person_id, name) VALUES ('plan1', ?, 'Plan')",
    args: [PERSON_ID],
  });
  await db.execute({
    sql: "INSERT INTO plan_days (id, plan_id, sort_index, name) VALUES (?, 'plan1', 0, 'Day 1')",
    args: [PLAN_DAY_ID],
  });
};

beforeAll(async () => {
  client = createClient({ url: ':memory:' });
  await migrate(client);
  await seed(client);

  const person = new Hono<{
    Variables: { personId: string; userId: string };
  }>();
  person.use('*', async (c, next) => {
    c.set('personId', PERSON_ID);
    c.set('userId', USER_ID);
    await next();
  });
  registerTrainingRoutes(
    person as unknown as Parameters<typeof registerTrainingRoutes>[0],
    client,
  );
  app = person;
}, 60_000);

afterAll(() => {
  client?.close();
  client = null;
  app = null;
});

describe('workout save route (planDayId linkage)', () => {
  test('retains planDayId on create and update while PLANS_IN_USE is off', async () => {
    expect(PLANS_IN_USE).toBe(false);

    const created = await app!.request('/workouts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(workoutPayload('Push')),
    });
    expect(created.status).toBe(201);
    const createdBody = (await created.json()) as { planDayId?: string };
    expect(createdBody.planDayId).toBe(PLAN_DAY_ID);
    expect((await getWorkout(client!, PERSON_ID, 'workout-1'))?.planDayId).toBe(
      PLAN_DAY_ID,
    );

    const updated = await app!.request('/workouts/workout-1', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(workoutPayload('Push again')),
    });
    expect(updated.status).toBe(200);
    const updatedBody = (await updated.json()) as { planDayId?: string };
    expect(updatedBody.planDayId).toBe(PLAN_DAY_ID);
    expect((await getWorkout(client!, PERSON_ID, 'workout-1'))?.planDayId).toBe(
      PLAN_DAY_ID,
    );
  });
});
