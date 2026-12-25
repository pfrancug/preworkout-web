import type { Client } from '@libsql/client';

import { createClient } from '@libsql/client';
import { Hono } from 'hono';
import { generateKeyPairSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { encryptSecret } from './apple.ts';
import { createAuth } from './auth.ts';
import { migrate } from './db.ts';
import { createPerson, deletePerson } from './repository.ts';
import {
  createAppleUser,
  createSession,
  deleteUserData,
  saveAppleRefreshToken,
} from './users.ts';

const SECRET = 'abcd1234efgh5678ijkl9012mnop3456';

let client: Client;

const createUser = (sub: string) =>
  createAppleUser(client, {
    sub,
    email: null,
    emailVerified: false,
    name: sub,
  });

const personOf = async (userId: string): Promise<string> =>
  String(
    (
      await client.execute({
        sql: 'SELECT id FROM people WHERE user_id = ?',
        args: [userId],
      })
    ).rows[0]!.id,
  );

/** One row in each table that needs an explicit delete. */
const seedPersonalData = async (userId: string): Promise<void> => {
  const personId = await personOf(userId);
  const exerciseId = `ex-${userId}`;
  const statements: [string, string[]][] = [
    [
      `INSERT INTO health_samples (person_id, uuid, type, date, start_at, end_at, value)
       VALUES (?, 's1', 'weight', '2026-12-01', '2026-12-01T07:00:00Z', '2026-12-01T07:00:00Z', 80)`,
      [personId],
    ],
    [
      "INSERT INTO health_steps (person_id, date, hour, steps) VALUES (?, '2026-12-01', 8, 500)",
      [personId],
    ],
    [
      `INSERT INTO health_workouts (person_id, uuid, date, start_at, end_at, activity_type, duration_sec)
       VALUES (?, 'w1', '2026-12-01', '2026-12-01T07:00:00Z', '2026-12-01T08:00:00Z', 37, 3600)`,
      [personId],
    ],
    [
      "INSERT INTO diary_entries (person_id, id, date, weight) VALUES (?, 1, '2026-12-01', 80)",
      [personId],
    ],
    [
      "INSERT INTO exercises (id, name, category, user_id, is_custom) VALUES (?, 'Own', 'strength', ?, 1)",
      [exerciseId, userId],
    ],
    [
      'INSERT INTO user_hidden_exercises (user_id, exercise_id) VALUES (?, ?)',
      [userId, exerciseId],
    ],
  ];
  for (const [sql, args] of statements) {
    await client.execute({ sql, args });
  }
};

/** Tables holding a row of the account, found through the schema. */
const tablesWithData = async (
  userId: string,
  personId: string,
): Promise<string[]> => {
  const tables = (
    await client.execute(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND sql NOT LIKE 'CREATE VIRTUAL%'",
    )
  ).rows.map((row) => String(row.name));
  const found: string[] = [];
  for (const table of tables) {
    const columns = (
      await client.execute(`PRAGMA table_info("${table}")`)
    ).rows.map((row) => String(row.name));
    for (const [column, id] of [
      ['user_id', userId],
      ['person_id', personId],
    ] as const) {
      if (!columns.includes(column)) {
        continue;
      }
      const { rows } = await client.execute({
        sql: `SELECT 1 FROM "${table}" WHERE ${column} = ? LIMIT 1`,
        args: [id],
      });
      if (rows.length > 0) {
        found.push(table);
      }
    }
  }

  return found.sort();
};

beforeEach(async () => {
  client = createClient({ url: ':memory:' });
  await migrate(client);
}, 60_000);

afterEach(() => {
  client.close();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('deleteUserData', () => {
  test('leaves nothing behind without cascades and keeps other accounts', async () => {
    const gone = await createUser('gone');
    const kept = await createUser('kept');
    await seedPersonalData(gone.id);
    await seedPersonalData(kept.id);
    const gonePerson = await personOf(gone.id);
    const keptPerson = await personOf(kept.id);
    // The Turso primary may not cascade: explicit deletes must be enough.
    await client.execute('PRAGMA foreign_keys = OFF');
    const before = await tablesWithData(gone.id, gonePerson);
    expect(before).toEqual(
      expect.arrayContaining([
        'health_samples',
        'health_steps',
        'health_workouts',
        'user_hidden_exercises',
      ]),
    );

    await deleteUserData(client, gone.id);

    expect(await tablesWithData(gone.id, gonePerson)).toEqual([]);
    expect(await tablesWithData(kept.id, keptPerson)).toEqual(before);
  });

  test('deletePerson removes one profile without cascades, never the owner', async () => {
    const user = await createUser('family');
    const ownerPerson = await personOf(user.id);
    await seedPersonalData(user.id);
    const child = await createPerson(client, user.id, { name: 'Child' });
    for (const [sql, args] of [
      [
        "INSERT INTO health_steps (person_id, date, hour, steps) VALUES (?, '2026-12-01', 8, 500)",
        [child.id],
      ],
      [
        "INSERT INTO workout_sessions (id, person_id, date) VALUES ('ws', ?, '2026-12-01')",
        [child.id],
      ],
      [
        "INSERT INTO workout_exercises (id, session_id, exercise_id, sort_index) VALUES ('we', 'ws', ?, 0)",
        [`ex-${user.id}`],
      ],
    ] as [string, string[]][]) {
      await client.execute({ sql, args });
    }
    await client.execute('PRAGMA foreign_keys = OFF');

    await deletePerson(client, child.id);
    expect(await tablesWithData('none', child.id)).toEqual([]);
    expect(
      (await client.execute('SELECT 1 FROM workout_exercises')).rows,
    ).toEqual([]);

    const before = await tablesWithData(user.id, ownerPerson);
    await deletePerson(client, ownerPerson);
    expect(await tablesWithData(user.id, ownerPerson)).toEqual(before);
  });

  test('every per-person and per-account table is covered by the deletion', async () => {
    const source = ['./users.ts', './person-data.ts']
      .map((file) => readFileSync(new URL(file, import.meta.url), 'utf8'))
      .join('\n');
    const tables = (
      await client.execute(
        "SELECT name, sql FROM sqlite_master WHERE type = 'table'",
      )
    ).rows
      .filter((row) => /\b(person_id|user_id)\b/.test(String(row.sql)))
      .map((row) => String(row.name));
    expect(tables.length).toBeGreaterThan(10);
    expect(
      tables.filter(
        (name) =>
          !source.includes(`'${name}'`) &&
          !source.includes(`DELETE FROM ${name} `),
      ),
    ).toEqual([]);
  });
});

describe('DELETE /auth/account: Apple token revocation', () => {
  let revoked: string[];
  let logged: ReturnType<typeof vi.spyOn>;

  const stubApple = (options: { exchange?: number; revoke?: number } = {}) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: { body: URLSearchParams }) => {
        if (url.endsWith('/auth/token')) {
          return Response.json(
            { refresh_token: 'fresh-token' },
            { status: options.exchange ?? 200 },
          );
        }
        revoked.push(init.body.get('token') ?? '');

        return new Response(null, { status: options.revoke ?? 200 });
      }),
    );
  };

  const deleteAccount = async (
    body: Record<string, unknown>,
    storedToken?: string,
  ) => {
    const user = await createUser('apple-sub');
    if (storedToken) {
      await saveAppleRefreshToken(
        client,
        user.id,
        encryptSecret(storedToken, SECRET),
        'fit.preworkout.web',
      );
    }
    const { token } = await createSession(client, user.id, 'bearer');
    const app = new Hono();
    createAuth(client).registerRoutes(app);
    const res = await app.request('/auth/account', {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    const left = await client.execute({
      sql: 'SELECT 1 FROM users WHERE id = ?',
      args: [user.id],
    });

    return { status: res.status, deleted: left.rows.length === 0 };
  };

  beforeEach(() => {
    revoked = [];
    logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    vi.stubEnv('SESSION_SECRET', SECRET);
    vi.stubEnv('APPLE_TEAM_ID', 'TEAM');
    vi.stubEnv('APPLE_BUNDLE_ID', 'fit.preworkout.app');
    vi.stubEnv('APPLE_SIGNIN_KEY_ID', 'KEY');
    vi.stubEnv(
      'APPLE_SIGNIN_PRIVATE_KEY',
      String(privateKey.export({ type: 'pkcs8', format: 'pem' })),
    );
  });

  test('revokes the token from authorizationCode and the stored one', async () => {
    stubApple();
    expect(
      await deleteAccount(
        { confirm: true, authorizationCode: 'code' },
        'stored-token',
      ),
    ).toEqual({ status: 204, deleted: true });
    expect(revoked).toEqual(['fresh-token', 'stored-token']);
    expect(logged).not.toHaveBeenCalled();
  });

  test('a failed code exchange is logged and the stored token still revoked', async () => {
    stubApple({ exchange: 400 });
    expect(
      await deleteAccount(
        { confirm: true, authorizationCode: 'code' },
        'stored-token',
      ),
    ).toEqual({ status: 204, deleted: true });
    expect(revoked).toEqual(['stored-token']);
    expect(logged).toHaveBeenCalledTimes(1);
  });

  test('no token at all, or a refused revoke, is logged; deletion goes on', async () => {
    stubApple();
    expect(await deleteAccount({ confirm: true })).toEqual({
      status: 204,
      deleted: true,
    });
    expect(String(logged.mock.calls[0]?.[0])).toContain('no token to revoke');

    logged.mockClear();
    stubApple({ revoke: 500 });
    expect(await deleteAccount({ confirm: true }, 'stored-token')).toEqual({
      status: 204,
      deleted: true,
    });
    expect(String(logged.mock.calls[0]?.[0])).toContain('revoke request');
    expect(JSON.stringify(logged.mock.calls)).not.toContain('stored-token');
  });
});
