import type { IUserSettings } from '../../shared/types.ts';
import type { Client } from '@libsql/client';

import { createClient } from '@libsql/client';
import { Hono } from 'hono';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';

import { DEFAULT_CATEGORIES } from '../../shared/activities.ts';
import { isoToday } from '../../shared/age.ts';
import { migrate } from '../db.ts';
import { categoriesStamp } from '../http/etag.ts';
import { createPerson, getSettings } from '../repository.ts';
import { createDataRoutes } from './data.ts';

let client: Client;
let app: Hono<{ Variables: { userId: string } }>;

const send = (method: string, path: string, body?: unknown, etag?: string) =>
  app.request(`/people/${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(etag ? { 'If-None-Match': etag } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

beforeAll(async () => {
  client = createClient({ url: ':memory:' });
  await migrate(client);
  await client.execute("INSERT INTO users (id) VALUES ('user-1')");
  app = new Hono<{ Variables: { userId: string } }>();
  app.use('*', async (c, next) => {
    c.set('userId', 'user-1');
    await next();
  });
  app.route('/', createDataRoutes(client));
}, 60_000);

afterAll(() => client.close());

describe('GET /categories before any were saved', () => {
  test('answers the defaults, also to a client holding the old null', async () => {
    const { id } = await createPerson(client, 'user-1', { name: 'A' });
    // ETag released apps stored together with the `null` body.
    const nullEtag = await categoriesStamp(client, id);

    const first = await send('GET', `${id}/categories`, undefined, nullEtag);
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual(DEFAULT_CATEGORIES);

    const etag = first.headers.get('ETag')!;
    expect(
      (await send('GET', `${id}/categories`, undefined, etag)).status,
    ).toBe(304);
  });

  test('saved categories, even an empty list, are never replaced', async () => {
    const { id } = await createPerson(client, 'user-1', { name: 'B' });
    for (const saved of [
      [{ id: 'yoga', icon: 'wind', name: 'Yoga', color: 'sky' }],
      [],
    ]) {
      expect((await send('PUT', `${id}/categories`, saved)).status).toBe(204);
      expect(await (await send('GET', `${id}/categories`)).json()).toEqual(
        saved,
      );
    }
  });
});

describe('profile birth date', () => {
  const tooYoung = `${Number(isoToday().slice(0, 4)) - 5}-01-01`;
  const settings = (birthDate: string | null) => ({
    name: 'A',
    lastName: '',
    age: '',
    birthDate,
    height: '181',
    sex: 'male',
    weight: '80',
  });

  test('an unchanged out-of-range date does not block other fields', async () => {
    const { id } = await createPerson(client, 'user-1', { name: 'C' });
    await client.execute({
      sql: 'UPDATE people SET birth_date = ? WHERE id = ?',
      args: [tooYoung, id],
    });

    expect(
      (await send('PUT', `${id}/settings`, settings(tooYoung))).status,
    ).toBe(204);
    expect(await getSettings(client, id)).toMatchObject<Partial<IUserSettings>>(
      { birthDate: tooYoung, height: '181', weight: '80' },
    );
    expect(
      (await send('PATCH', id, { birthDate: tooYoung, height: '182' })).status,
    ).toBe(200);

    // Other fields of the same body are still validated.
    expect(
      (await send('PATCH', id, { birthDate: tooYoung, height: '9999' })).status,
    ).toBe(400);
  });

  test('a new out-of-range date is still rejected', async () => {
    const { id } = await createPerson(client, 'user-1', { name: 'D' });
    expect(
      (await send('PUT', `${id}/settings`, settings(tooYoung))).status,
    ).toBe(400);
    expect((await getSettings(client, id))?.birthDate).toBeNull();
  });
});

describe('POST /people', () => {
  test('refuses to add a second person', async () => {
    const count = async () =>
      (await client.execute('SELECT COUNT(*) AS n FROM people')).rows[0]?.n;
    const before = await count();

    const response = await app.request('/people', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Second' }),
    });

    expect(response.status).toBe(403);
    expect(await count()).toBe(before);
  });
});
