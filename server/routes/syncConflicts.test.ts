import type {
  ICalendarEntry,
  IRowData,
  ISyncConflictCalendarResolution,
  ISyncConflictDiaryResolution,
} from '../../shared/types.ts';
import type { Client } from '@libsql/client';

import { createClient } from '@libsql/client';
import { Hono } from 'hono';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from 'vitest';

import { migrate } from '../db.ts';
import {
  createCalendarEntry,
  createPerson,
  getCalendarEntries,
  getDiary,
  upsertDiaryEntry,
} from '../repository.ts';
import { createDataRoutes } from './data.ts';

let client: Client | null = null;
let app: Hono<{ Variables: { userId: string } }> | null = null;
let activeUserId = 'user-1';

const postResolve = async (
  prefix: string,
  personId: string,
  recordId: string | number,
  body: unknown,
) =>
  app!.request(
    `${prefix}/people/${personId}/sync-conflicts/${recordId}/resolve`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
  );

const seedDiaryPair = async (personId: string, date: string) => {
  const first = await upsertDiaryEntry(client!, personId, {
    clientUuid: `diary-${date}-a`,
    date,
    weight: 80,
    kcal: 2000,
  });
  const second = await upsertDiaryEntry(client!, personId, {
    clientUuid: `diary-${date}-b`,
    date,
    weight: 81,
    kcal: 2100,
  });

  return { first, second };
};

const seedCalendarPair = async (personId: string, uuid: string) => {
  const first = await createCalendarEntry(client!, personId, '2026-05-01', {
    id: uuid,
    type: 'activity',
    time: '10:00',
    name: 'Run',
  });
  const second = await createCalendarEntry(client!, personId, '2026-05-01', {
    id: uuid,
    type: 'activity',
    time: '10:00',
    name: 'Ride',
  });

  return { first, second };
};

beforeAll(async () => {
  client = createClient({ url: ':memory:' });
  await migrate(client);
  await client.execute({
    sql: 'INSERT INTO users (id) VALUES (?), (?)',
    args: ['user-1', 'user-2'],
  });

  const dataApp = createDataRoutes(client);
  app = new Hono<{ Variables: { userId: string } }>();
  app.use('*', async (c, next) => {
    c.set('userId', activeUserId);
    await next();
  });
  // Same double mount as server/app.ts: legacy and versioned prefixes.
  app.route('/api', dataApp);
  app.route('/api/v1', dataApp);
}, 60_000);

afterAll(() => {
  client?.close();
  client = null;
  app = null;
});

beforeEach(() => {
  activeUserId = 'user-1';
});

describe('sync conflict resolve route', () => {
  test('diary: keeping the first record clears its marker and tombstones the loser', async () => {
    const person = await createPerson(client!, 'user-1', { name: 'A' });
    const { first, second } = await seedDiaryPair(person.id, '2026-05-02');

    const res = await postResolve('/api', person.id, first.id, {
      table: 'diary',
      dropId: second.id,
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as ISyncConflictDiaryResolution;
    expect(body.id).toBe(first.id);
    expect(body.kcal).toBe(2000);
    expect(body.syncConflictResolved).toBe(true);
    expect(body.syncConflictAt).toBeUndefined();
    expect(body.contentHash).toEqual(expect.any(String));

    expect(await getDiary(client!, person.id)).toMatchObject([
      { id: first.id, kcal: 2000 },
    ]);
    const withDeleted = await getDiary(client!, person.id, {
      includeDeleted: true,
    });
    const loser = withDeleted.find((r) => r.id === second.id);
    expect(loser?.deletedAt).toEqual(expect.any(String));
  });

  test('diary: keeping the second record works via the /api/v1 alias', async () => {
    const person = await createPerson(client!, 'user-1', { name: 'A' });
    const { first, second } = await seedDiaryPair(person.id, '2026-05-03');

    const res = await postResolve('/api/v1', person.id, second.id, {
      table: 'diary',
      dropId: first.id,
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as ISyncConflictDiaryResolution;
    expect(body.id).toBe(second.id);
    expect(body.kcal).toBe(2100);
    expect(body.syncConflictResolved).toBe(true);

    const rows = await getDiary(client!, person.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.id).toBe(second.id);
  });

  test('calendar: both directions resolve, loser hidden by default', async () => {
    const person = await createPerson(client!, 'user-1', { name: 'A' });

    const keepFirst = await seedCalendarPair(person.id, 'cal-uuid-1');
    const resFirst = await postResolve('/api', person.id, keepFirst.first.id, {
      table: 'calendar',
      dropId: keepFirst.second.id,
    });
    expect(resFirst.status).toBe(200);
    const bodyFirst =
      (await resFirst.json()) as ISyncConflictCalendarResolution;
    expect(bodyFirst.id).toBe(keepFirst.first.id);
    expect(bodyFirst.name).toBe('Run');
    expect(bodyFirst.syncConflictResolved).toBe(true);
    expect(bodyFirst.syncConflictAt).toBeUndefined();

    const keepSecond = await seedCalendarPair(person.id, 'cal-uuid-2');
    const resSecond = await postResolve(
      '/api/v1',
      person.id,
      keepSecond.second.id,
      { table: 'calendar', dropId: keepSecond.first.id },
    );
    expect(resSecond.status).toBe(200);
    const bodySecond =
      (await resSecond.json()) as ISyncConflictCalendarResolution;
    expect(bodySecond.id).toBe(keepSecond.second.id);
    expect(bodySecond.name).toBe('Ride');

    const visible = await getCalendarEntries(client!, person.id);
    const day = Object.values(visible['2026-05-01'] ?? {});
    expect(day.map((e) => e.id).sort()).toEqual(
      [keepFirst.first.id, keepSecond.second.id].sort(),
    );
    const withDeleted = await getCalendarEntries(
      client!,
      person.id,
      null,
      null,
      {
        includeDeleted: true,
      },
    );
    expect(withDeleted['2026-05-01']?.[keepFirst.second.id]?.deletedAt).toEqual(
      expect.any(String),
    );
    expect(withDeleted['2026-05-01']?.[keepSecond.first.id]?.deletedAt).toEqual(
      expect.any(String),
    );
  });

  test('replay: resolving an already-resolved pair returns the kept record unchanged', async () => {
    const person = await createPerson(client!, 'user-1', { name: 'A' });
    const { first, second } = await seedDiaryPair(person.id, '2026-05-04');

    const firstRes = await postResolve('/api', person.id, first.id, {
      table: 'diary',
      dropId: second.id,
    });
    expect(firstRes.status).toBe(200);
    const firstBody = (await firstRes.json()) as ISyncConflictDiaryResolution;
    const loserBefore = (
      await getDiary(client!, person.id, { includeDeleted: true })
    ).find((r) => r.id === second.id);

    const replayRes = await postResolve('/api', person.id, first.id, {
      table: 'diary',
      dropId: second.id,
    });
    expect(replayRes.status).toBe(200);
    const replayBody = (await replayRes.json()) as ISyncConflictDiaryResolution;
    expect(replayBody.id).toBe(first.id);
    expect(replayBody.syncConflictResolved).toBe(true);
    expect(replayBody.updatedAt).toBe(firstBody.updatedAt);

    const loserAfter = (
      await getDiary(client!, person.id, { includeDeleted: true })
    ).find((r) => r.id === second.id);
    expect(loserAfter?.deletedAt).toBe(loserBefore?.deletedAt);
    expect(await getDiary(client!, person.id)).toHaveLength(1);
  });

  test('cross-person: records of another person are not found and stay untouched', async () => {
    const owner = await createPerson(client!, 'user-1', { name: 'A' });
    const other = await createPerson(client!, 'user-1', { name: 'B' });
    const { first, second } = await seedDiaryPair(owner.id, '2026-05-05');

    // Same account, wrong person in the path: the pair is not visible there.
    const wrongPerson = await postResolve('/api', other.id, first.id, {
      table: 'diary',
      dropId: second.id,
    });
    expect(wrongPerson.status).toBe(404);

    // A person owned by another account is rejected by the person router.
    activeUserId = 'user-2';
    const wrongUser = await postResolve('/api', owner.id, first.id, {
      table: 'diary',
      dropId: second.id,
    });
    expect(wrongUser.status).toBe(404);
    activeUserId = 'user-1';

    const rows = await getDiary(client!, owner.id);
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row.syncConflictAt).toEqual(expect.any(String));
      expect(row.deletedAt).toBeUndefined();
    }
  });

  test('mismatched pairs, tables and bodies are rejected without state change', async () => {
    const person = await createPerson(client!, 'user-1', { name: 'A' });
    const { first, second } = await seedDiaryPair(person.id, '2026-05-06');
    const lone = await upsertDiaryEntry(client!, person.id, {
      date: '2026-05-07',
      weight: 70,
    });

    // Unrelated records (different date, no conflict marker).
    const unrelated = await postResolve('/api', person.id, first.id, {
      table: 'diary',
      dropId: lone.id,
    });
    expect(unrelated.status).toBe(400);

    // Diary pair addressed through the calendar table.
    const wrongTable = await postResolve('/api', person.id, first.id, {
      table: 'calendar',
      dropId: String(second.id),
    });
    expect(wrongTable.status).toBe(404);

    // Missing dropId, and dropId equal to the kept record.
    const missing = await postResolve('/api', person.id, first.id, {
      table: 'diary',
    });
    expect(missing.status).toBe(400);
    const same = await postResolve('/api', person.id, first.id, {
      table: 'diary',
      dropId: first.id,
    });
    expect(same.status).toBe(400);

    // Unknown loser id.
    const unknown = await postResolve('/api', person.id, first.id, {
      table: 'diary',
      dropId: 999_999,
    });
    expect(unknown.status).toBe(404);

    const rows = await getDiary(client!, person.id);
    expect(rows).toHaveLength(3);
    expect(rows.find((r) => r.id === first.id)?.syncConflictAt).toEqual(
      expect.any(String),
    );
    expect(rows.find((r) => r.id === second.id)?.syncConflictAt).toEqual(
      expect.any(String),
    );
  });

  test('calendar entry shape is preserved on the kept record', async () => {
    const person = await createPerson(client!, 'user-1', { name: 'A' });
    const { first, second } = await seedCalendarPair(person.id, 'cal-uuid-3');

    const res = await postResolve('/api', person.id, second.id, {
      table: 'calendar',
      dropId: first.id,
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as ISyncConflictCalendarResolution & {
      clientUuid?: string;
    };
    const kept: ICalendarEntry = body;
    expect(kept.type).toBe('activity');
    expect(kept.time).toBe('10:00');
    expect(body.clientUuid).toBe('cal-uuid-3');
    // The diary-only fields must not leak into a calendar response.
    expect(body as unknown as IRowData).not.toHaveProperty('kcal');
  });
});
