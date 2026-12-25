import type { IExercise } from '../../shared/training.ts';
import type { Client } from '@libsql/client';

import { createClient } from '@libsql/client';
import { Hono } from 'hono';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';

import { migrate } from '../db.ts';
import { createExerciseRoutes } from '../routes/training.ts';
import { createExercise } from './exercises.ts';

const CLIENT_ID = 'custom-3F2504E0-4F89-41D3-9A0C-0305E82C3301';

const input = {
  name: 'Offline press',
  modality: 'gym' as const,
  category: 'push' as const,
  muscles: [],
  musclesPrimary: [],
  equipment: [],
  family: null,
  difficulty: null,
  measurement: 'reps' as const,
  description: '',
  variants: [],
  prevExerciseId: null,
  nextExerciseId: null,
  archived: false,
};

let client: Client;

const as = (userId: string) => {
  const app = new Hono<{ Variables: { userId: string } }>();
  app.use('*', async (c, next) => {
    c.set('userId', userId);
    await next();
  });
  app.route('/', createExerciseRoutes(client));

  return {
    post: (body: unknown) =>
      app.request('/exercises', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
    delete: (id: string) =>
      app.request(`/exercises/${id}`, { method: 'DELETE' }),
  };
};

beforeAll(async () => {
  client = createClient({ url: ':memory:' });
  await migrate(client);
  for (const id of ['user-a', 'user-b']) {
    await client.execute({
      sql: 'INSERT INTO users (id) VALUES (?)',
      args: [id],
    });
  }
}, 60_000);

afterAll(() => client.close());

describe('POST /exercises with clientId', () => {
  test('uses the id; a repeat returns the stored exercise', async () => {
    const first = await as('user-a').post({ ...input, clientId: CLIENT_ID });
    expect(first.status).toBe(201);
    expect(((await first.json()) as IExercise).id).toBe(CLIENT_ID);

    const repeat = await as('user-a').post({
      ...input,
      name: 'Changed',
      clientId: CLIENT_ID,
    });
    expect(repeat.status).toBe(200);
    expect(await repeat.json()).toMatchObject({
      id: CLIENT_ID,
      name: 'Offline press',
    });
    // Same outcome when two creates race past the route's lookup.
    expect(
      await createExercise(client, 'user-a', input, CLIENT_ID),
    ).toMatchObject({ id: CLIENT_ID });
  });

  test("another account's or a library id is refused without leaking it", async () => {
    const res = await as('user-b').post({
      ...input,
      name: 'Stolen',
      clientId: CLIENT_ID,
    });
    expect(res.status).toBe(409);
    expect(await res.text()).not.toContain('Offline press');
    expect(await createExercise(client, 'user-b', input, CLIENT_ID)).toBe(
      'taken',
    );
    const { rows } = await client.execute({
      sql: 'SELECT name, user_id FROM exercises WHERE id = ?',
      args: [CLIENT_ID],
    });
    expect(rows[0]).toMatchObject({ name: 'Offline press', user_id: 'user-a' });
  });

  test('a replay after deletion does not bring the exercise back', async () => {
    expect((await as('user-a').delete(CLIENT_ID)).status).toBe(204);
    const replay = await as('user-a').post({ ...input, clientId: CLIENT_ID });
    expect(replay.status).toBe(200);
    expect(((await replay.json()) as IExercise).deletedAt).toEqual(
      expect.any(String),
    );
  });

  test('malformed ids are rejected; without one the server picks the id', async () => {
    for (const clientId of ['ex1', 'custom-1', `${CLIENT_ID}0`, 5]) {
      expect((await as('user-a').post({ ...input, clientId })).status).toBe(
        400,
      );
    }
    const res = await as('user-a').post(input);
    expect(res.status).toBe(201);
    expect(((await res.json()) as IExercise).id).toMatch(/^custom-/);
  });
});
