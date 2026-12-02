/** SQL for accounts (`users`) and sessions (see db/migrations/019_users_auth.sql). */
import type { DB } from './db.ts';

import { createHash, randomBytes, randomUUID } from 'node:crypto';

/** Account that owns all data from before accounts existed. */
export const OWNER_USER_ID = 'owner-user';

/** Session lifetime (same as the old password cookie). */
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

export const getUser = (db: DB, userId: string): IUserRow | null =>
  (db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as
    | IUserRow
    | undefined) ?? null;

export const findUserByAppleSub = (db: DB, sub: string): IUserRow | null =>
  (db.prepare('SELECT * FROM users WHERE apple_sub = ?').get(sub) as
    | IUserRow
    | undefined) ?? null;

export const isAdmin = (db: DB, userId: string): boolean =>
  getUser(db, userId)?.is_admin === 1;

/** Account that owns a given person profile, if any. */
export const personUserId = (db: DB, personId: string): string | undefined =>
  (
    db.prepare('SELECT user_id FROM people WHERE id = ?').get(personId) as
      | { user_id: string | null }
      | undefined
  )?.user_id ?? undefined;

/** New account with its own main profile (`people` row, is_owner = 1). */
export const createAppleUser = (
  db: DB,
  input: {
    sub: string;
    email: string | null;
    emailVerified: boolean;
    name: string;
  },
): IUserRow => {
  const id = randomUUID();
  const at = now();
  db.transaction(() => {
    db.prepare(
      `INSERT INTO users (id, apple_sub, email, email_verified, name, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      input.sub,
      input.email,
      input.emailVerified ? 1 : 0,
      input.name,
      at,
      at,
    );
    db.prepare(
      'INSERT INTO people (id, user_id, is_owner, name) VALUES (?, ?, 1, ?)',
    ).run(randomUUID(), id, input.name);
  })();

  return getUser(db, id) as IUserRow;
};

/** Links an Apple ID to an existing account (e.g. `owner-user`). */
export const linkAppleSub = (
  db: DB,
  userId: string,
  input: { sub: string; email: string | null; emailVerified: boolean },
): void => {
  db.prepare(
    `UPDATE users SET apple_sub = ?, email = COALESCE(?, email),
       email_verified = CASE WHEN ? IS NULL THEN email_verified ELSE ? END, updated_at = ?
     WHERE id = ?`,
  ).run(
    input.sub,
    input.email,
    input.email,
    input.emailVerified ? 1 : 0,
    now(),
    userId,
  );
};

export const saveAppleRefreshToken = (
  db: DB,
  userId: string,
  encrypted: string,
  clientId: string,
): void => {
  db.prepare(
    'UPDATE users SET apple_refresh_token = ?, apple_client_id = ?, updated_at = ? WHERE id = ?',
  ).run(encrypted, clientId, now(), userId);
};

// Sessions

export const hashToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex');

export const createSession = (
  db: DB,
  userId: string,
  kind: 'cookie' | 'bearer',
  method: 'apple' | 'password',
): { token: string; expiresAt: string } => {
  const token = `${TOKEN_PREFIX}${randomBytes(32).toString('base64url')}`;
  const expiresAt = new Date(
    Date.now() + SESSION_MAX_AGE_S * 1000,
  ).toISOString();
  db.prepare(
    `INSERT INTO sessions (id, user_id, token_hash, kind, method, expires_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(randomUUID(), userId, hashToken(token), kind, method, expiresAt);

  return { token, expiresAt };
};

interface SessionRow {
  id: string;
  user_id: string;
  method: 'apple' | 'password';
  expires_at: string;
  last_used_at: string;
}

/** Account of a valid (not expired) session token, or null. */
export const sessionUser = (
  db: DB,
  token: string,
): { userId: string; method: 'apple' | 'password' } | null => {
  const row = db
    .prepare(
      `SELECT s.id, s.user_id, s.method, s.expires_at, s.last_used_at FROM sessions s
       JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`,
    )
    .get(hashToken(token)) as SessionRow | undefined;
  if (!row || row.expires_at < now()) {
    return null;
  }
  // Touch at most once a day (every write costs a Turso round trip).
  if (Date.now() - Date.parse(row.last_used_at) > 24 * 3600 * 1000) {
    db.prepare('UPDATE sessions SET last_used_at = ? WHERE id = ?').run(
      now(),
      row.id,
    );
  }

  return { userId: row.user_id, method: row.method };
};

export const deleteSession = (db: DB, token: string): void => {
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token));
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
export const deleteUserData = (db: DB, userId: string): void => {
  db.transaction(() => {
    const people = (
      db.prepare('SELECT id FROM people WHERE user_id = ?').all(userId) as {
        id: string;
      }[]
    ).map((p) => p.id);
    for (const personId of people) {
      db.prepare(
        `DELETE FROM workout_sets WHERE workout_exercise_id IN (
           SELECT we.id FROM workout_exercises we
           JOIN workout_sessions ws ON ws.id = we.session_id WHERE ws.person_id = ?)`,
      ).run(personId);
      db.prepare(
        `DELETE FROM workout_exercises WHERE session_id IN (
           SELECT id FROM workout_sessions WHERE person_id = ?)`,
      ).run(personId);
      db.prepare('DELETE FROM workout_sessions WHERE person_id = ?').run(
        personId,
      );
      db.prepare('DELETE FROM plan_proposals WHERE person_id = ?').run(
        personId,
      );
      db.prepare(
        `DELETE FROM plan_exercises WHERE day_id IN (
           SELECT d.id FROM plan_days d JOIN training_plans p ON p.id = d.plan_id
           WHERE p.person_id = ?)`,
      ).run(personId);
      db.prepare(
        `DELETE FROM plan_days WHERE plan_id IN (
           SELECT id FROM training_plans WHERE person_id = ?)`,
      ).run(personId);
      db.prepare('DELETE FROM training_plans WHERE person_id = ?').run(
        personId,
      );
    }
    // The person row goes first: workout_sources rows may only be deleted
    // once their person (or workout) is gone (trigger in 014).
    db.prepare('DELETE FROM people WHERE user_id = ?').run(userId);
    for (const personId of people) {
      for (const table of PERSON_TABLES) {
        db.prepare(`DELETE FROM ${table} WHERE person_id = ?`).run(personId);
      }
    }
    db.prepare('DELETE FROM exercises WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM user_preferences WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM oauth_codes WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM oauth_grants WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM users WHERE id = ?').run(userId);
  })();
};
