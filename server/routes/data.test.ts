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

describe('PATCH /calendar/entries/:entryId with a date', () => {
  const setup = async () => {
    const person = await createPerson(client, 'user-1', { name: 'Mover' });
    const created = await send('POST', `${person.id}/calendar/entries`, {
      date: '2026-05-01',
      entry: { type: 'custom', name: 'Run', time: '07:00', id: 'move-1' },
    });
    const entry = (await created.json()) as {
      id: string;
      contentHash: string;
    };
    const list = async () =>
      (await (await send('GET', `${person.id}/calendar/entries`)).json()) as {
        [date: string]: {
          [id: string]: { note?: string; contentHash: string };
        };
      };

    return { person, entry, list };
  };

  test('moves the entry under the same id and refreshes its hash', async () => {
    const { person, entry, list } = await setup();
    const path = `${person.id}/calendar/entries/${entry.id}`;
    const moved = await send('PATCH', path, {
      date: '2026-05-03',
      note: 'easy',
    });
    expect(moved.status).toBe(204);
    const days = await list();
    expect(Object.keys(days)).toEqual(['2026-05-03']);
    expect(days['2026-05-03'][entry.id].note).toBe('easy');
    expect(days['2026-05-03'][entry.id].contentHash).not.toBe(
      entry.contentHash,
    );

    // A client that sends no date leaves the entry where it is.
    expect((await send('PATCH', path, { note: 'hard' })).status).toBe(204);
    expect(Object.keys(await list())).toEqual(['2026-05-03']);
  });

  test('refuses a day that does not exist', async () => {
    const { person, entry, list } = await setup();
    for (const date of ['2026-02-30', 'tomorrow', '', null]) {
      const answer = await send(
        'PATCH',
        `${person.id}/calendar/entries/${entry.id}`,
        { date },
      );
      expect(answer.status).toBe(400);
    }
    expect(Object.keys(await list())).toEqual(['2026-05-01']);
  });

  test('does not move an entry of another person', async () => {
    const { entry, list } = await setup();
    const other = await createPerson(client, 'user-1', { name: 'Other' });
    const answer = await send(
      'PATCH',
      `${other.id}/calendar/entries/${entry.id}`,
      { date: '2026-05-03' },
    );
    expect(answer.status).toBe(404);
    expect(Object.keys(await list())).toEqual(['2026-05-01']);
  });

  test('keeps an entry with a workout on its day', async () => {
    const { person, entry, list } = await setup();
    await client.execute({
      sql: `INSERT INTO workout_sessions (id, person_id, date, title, calendar_entry_id)
            VALUES (?, ?, ?, ?, ?)`,
      args: [`w-${person.id}`, person.id, '2026-05-01', 'Run', entry.id],
    });
    const path = `${person.id}/calendar/entries/${entry.id}`;
    expect((await send('PATCH', path, { date: '2026-05-03' })).status).toBe(
      400,
    );
    // Sending the day it is already on is not a move.
    expect(
      (await send('PATCH', path, { date: '2026-05-01', note: 'x' })).status,
    ).toBe(204);
    expect(Object.keys(await list())).toEqual(['2026-05-01']);
  });
});
