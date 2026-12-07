/** SQL for accounts (`users`) and sessions (see db/migrations/019_users_auth.sql). */
import type { Executor } from './sql.ts';
import type { Client } from '@libsql/client';

import { createHash, randomBytes, randomUUID } from 'node:crypto';

import { queryAll, queryOne, runSql, withWriteTx } from './sql.ts';

/** Account that owns all data from before accounts existed. */
export const OWNER_USER_ID = 'owner-user';

/** Session lifetime (180 days). */
export const SESSION_MAX_AGE_S = 60 * 60 * 24 * 180;

/** Prefix of new opaque session tokens (old signed cookies start with `v1.`). */
export const TOKEN_PREFIX = 's1.';

const now = () => new Date().toISOString();

export interface IUserRow {
  id: string;
  apple_sub: string | null;
  email: string | null;
  email_verified: number;
  name: string;
  is_admin: number;
  apple_refresh_token: string | null;
  apple_client_id: string | null;
}

export interface IAccount {
  id: string;
  name: string;
  email: string | null;
  appleLinked: boolean;
  isAdmin: boolean;
}

export const toAccount = (u: IUserRow): IAccount => ({
  id: u.id,
  name: u.name,
  email: u.email,
  appleLinked: !!u.apple_sub,
  isAdmin: u.is_admin === 1,
});

export const getUser = async (
  client: Executor,
  userId: string,
): Promise<IUserRow | null> =>
  (await queryOne<IUserRow>(client, 'SELECT * FROM users WHERE id = ?', [
    userId,
  ])) ?? null;

export const findUserByAppleSub = async (
  client: Executor,
  sub: string,
): Promise<IUserRow | null> =>
  (await queryOne<IUserRow>(client, 'SELECT * FROM users WHERE apple_sub = ?', [
    sub,
  ])) ?? null;

export const isAdmin = async (
  client: Executor,
  userId: string,
): Promise<boolean> => (await getUser(client, userId))?.is_admin === 1;

/** Account that owns a given person profile, if any. */
export const personUserId = async (
  client: Executor,
  personId: string,
): Promise<string | undefined> =>
  (
    await queryOne<{ user_id: string | null }>(
      client,
      'SELECT user_id FROM people WHERE id = ?',
      [personId],
    )
  )?.user_id ?? undefined;

/** New account with its own main profile (`people` row, is_owner = 1). */
export const createAppleUser = async (
  client: Client,
  input: {
    sub: string;
    email: string | null;
    emailVerified: boolean;
    name: string;
  },
): Promise<IUserRow> => {
  const id = randomUUID();
  const at = now();
  await withWriteTx(client, async (tx) => {
    await runSql(
      tx,
      `INSERT INTO users (id, apple_sub, email, email_verified, name, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        input.sub,
        input.email,
        input.emailVerified ? 1 : 0,
        input.name,
        at,
        at,
      ],
    );
    await runSql(
      tx,
      'INSERT INTO people (id, user_id, is_owner, name) VALUES (?, ?, 1, ?)',
      [randomUUID(), id, input.name],
    );
  });

  return (await getUser(client, id)) as IUserRow;
};

/** Links an Apple ID to an existing account (e.g. `owner-user`). */
export const linkAppleSub = async (
  client: Executor,
  userId: string,
  input: { sub: string; email: string | null; emailVerified: boolean },
): Promise<void> => {
  await runSql(
    client,
    `UPDATE users SET apple_sub = ?, email = COALESCE(?, email),
       email_verified = CASE WHEN ? IS NULL THEN email_verified ELSE ? END, updated_at = ?
     WHERE id = ?`,
    [
      input.sub,
      input.email,
      input.email,
      input.emailVerified ? 1 : 0,
      now(),
      userId,
    ],
  );
};

export const saveAppleRefreshToken = async (
  client: Executor,
  userId: string,
  encrypted: string,
  clientId: string,
): Promise<void> => {
  await runSql(
    client,
    'UPDATE users SET apple_refresh_token = ?, apple_client_id = ?, updated_at = ? WHERE id = ?',
    [encrypted, clientId, now(), userId],
  );
};

// Sessions

export const hashToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex');

export const createSession = async (
  client: Executor,
  userId: string,
  kind: 'cookie' | 'bearer',
): Promise<{ token: string; expiresAt: string }> => {
  const token = `${TOKEN_PREFIX}${randomBytes(32).toString('base64url')}`;
  const expiresAt = new Date(
    Date.now() + SESSION_MAX_AGE_S * 1000,
  ).toISOString();
  await runSql(
    client,
    `INSERT INTO sessions (id, user_id, token_hash, kind, method, expires_at)
     VALUES (?, ?, ?, ?, 'apple', ?)`,
    [randomUUID(), userId, hashToken(token), kind, expiresAt],
  );

  return { token, expiresAt };
};

interface SessionRow {
  id: string;
  user_id: string;
  method: string;
  expires_at: string;
  last_used_at: string;
}

/** Account of a valid (not expired) session token, or null. */
export const sessionUser = async (
  client: Executor,
  token: string,
): Promise<{ userId: string; method: string } | null> => {
  const row = await queryOne<SessionRow>(
    client,
    `SELECT s.id, s.user_id, s.method, s.expires_at, s.last_used_at FROM sessions s
       JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`,
    [hashToken(token)],
  );
  if (!row || row.expires_at < now()) {
    return null;
  }
  // Touch at most once a day (every write costs a Turso round trip).
  if (Date.now() - Date.parse(row.last_used_at) > 24 * 3600 * 1000) {
    await runSql(client, 'UPDATE sessions SET last_used_at = ? WHERE id = ?', [
      now(),
      row.id,
    ]);
  }

  return { userId: row.user_id, method: row.method };
};

export const deleteSession = async (
  client: Executor,
  token: string,
): Promise<void> => {
  await runSql(client, 'DELETE FROM sessions WHERE token_hash = ?', [
    hashToken(token),
  ]);
};

// Account deletion

/** Tables reached through people.id (deleted explicitly: the Turso primary may not cascade). */
const PERSON_TABLES = [
  'workout_sources',
  'ai_jobs',
  'ai_reports',
  'plan_proposals',
  'drafts',
  'nutrition_goal_history',
  'nutrition_goals',
  'chat_messages',
  'calendar_notes',
  'calendar_entries',
  'activity_categories',
  'diary_entries',
];

/** Deletes an account and everything it owns (profiles, logs, custom exercises, sessions). */
export const deleteUserData = async (
  client: Client,
  userId: string,
): Promise<void> => {
  await withWriteTx(client, async (tx) => {
    const people = (
      await queryAll<{ id: string }>(
        tx,
        'SELECT id FROM people WHERE user_id = ?',
        [userId],
      )
    ).map((p) => p.id);
    for (const personId of people) {
      await runSql(
        tx,
        `DELETE FROM workout_sets WHERE workout_exercise_id IN (
           SELECT we.id FROM workout_exercises we
           JOIN workout_sessions ws ON ws.id = we.session_id WHERE ws.person_id = ?)`,
        [personId],
      );
      await runSql(
        tx,
        `DELETE FROM workout_exercises WHERE session_id IN (
           SELECT id FROM workout_sessions WHERE person_id = ?)`,
        [personId],
      );
      await runSql(tx, 'DELETE FROM workout_sessions WHERE person_id = ?', [
        personId,
      ]);
      await runSql(tx, 'DELETE FROM plan_proposals WHERE person_id = ?', [
        personId,
      ]);
      await runSql(
        tx,
        `DELETE FROM plan_exercises WHERE day_id IN (
           SELECT d.id FROM plan_days d JOIN training_plans p ON p.id = d.plan_id
           WHERE p.person_id = ?)`,
        [personId],
      );
      await runSql(
        tx,
        `DELETE FROM plan_days WHERE plan_id IN (
           SELECT id FROM training_plans WHERE person_id = ?)`,
        [personId],
      );
      await runSql(tx, 'DELETE FROM training_plans WHERE person_id = ?', [
        personId,
      ]);
    }
    // The person row goes first: workout_sources rows may only be deleted
    // once their person (or workout) is gone (trigger in 014).
    await runSql(tx, 'DELETE FROM people WHERE user_id = ?', [userId]);
    for (const personId of people) {
      for (const table of PERSON_TABLES) {
        await runSql(tx, `DELETE FROM ${table} WHERE person_id = ?`, [
          personId,
        ]);
      }
    }
    await runSql(tx, 'DELETE FROM exercises WHERE user_id = ?', [userId]);
    await runSql(tx, 'DELETE FROM user_preferences WHERE user_id = ?', [
      userId,
    ]);
    await runSql(tx, 'DELETE FROM sessions WHERE user_id = ?', [userId]);
    await runSql(tx, 'DELETE FROM oauth_codes WHERE user_id = ?', [userId]);
    await runSql(tx, 'DELETE FROM oauth_grants WHERE user_id = ?', [userId]);
    await runSql(tx, 'DELETE FROM users WHERE id = ?', [userId]);
  });
};
