/** HTTP ETag / If-None-Match helpers for list endpoints. */
import type { DB } from '../db.ts';
import type { Context } from 'hono';

export const etagMatches = (
  given: string | undefined,
  etag: string,
): boolean => {
  if (!given) {
    return false;
  }

  return given
    .split(',')
    .map((part) => part.trim())
    .includes(etag);
};

export const stampEtag = (
  ...parts: Array<string | number | null | undefined>
): string => `"${parts.map((part) => part ?? '').join(':')}"`;

const countStamp = (
  db: DB,
  sql: string,
  params: unknown[],
  extra: Array<string | number | null | undefined> = [],
): string => {
  const row = db.prepare(sql).get(...params) as {
    count: number | bigint;
    updatedAt: string | null;
  };

  return stampEtag(row.updatedAt, Number(row.count) || 0, ...extra);
};

/** Set ETag headers and return a 304 when If-None-Match matches. */
export const ifFresh = (c: Context, etag: string): Response | null => {
  c.header('ETag', etag);
  c.header('Cache-Control', 'private, must-revalidate');
  if (etagMatches(c.req.header('If-None-Match'), etag)) {
    return c.body(null, 304);
  }

  return null;
};

export const jsonWithEtag = (
  c: Context,
  etag: string,
  body: unknown | (() => unknown),
): Response => {
  const fresh = ifFresh(c, etag);
  if (fresh) {
    return fresh;
  }

  return c.json(typeof body === 'function' ? body() : body);
};

export const peopleStamp = (db: DB, userId: string): string =>
  countStamp(
    db,
    `SELECT COUNT(*) AS count, MAX(updated_at) AS updatedAt
     FROM people WHERE user_id = ?`,
    [userId],
  );

export const personStamp = (db: DB, personId: string): string =>
  countStamp(
    db,
    `SELECT 1 AS count, updated_at AS updatedAt FROM people WHERE id = ?`,
    [personId],
  );

export const preferencesStamp = (db: DB, userId: string): string =>
  countStamp(
    db,
    `SELECT COUNT(*) AS count, MAX(key || ':' || value) AS updatedAt
     FROM user_preferences WHERE user_id = ?`,
    [userId],
  );

export const categoriesStamp = (db: DB, personId: string): string =>
  countStamp(
    db,
    `SELECT COUNT(*) AS count, p.updated_at AS updatedAt
     FROM people p
     LEFT JOIN activity_categories c ON c.person_id = p.id
     WHERE p.id = ?
     GROUP BY p.id`,
    [personId],
  );

export const diaryStamp = (db: DB, personId: string): string =>
  countStamp(
    db,
    `SELECT COUNT(*) AS count, MAX(date) || ':' || MAX(id) AS updatedAt
     FROM diary_entries WHERE person_id = ?`,
    [personId],
  );

export const workoutsStamp = (
  db: DB,
  personId: string,
  from: string | null,
  to: string | null,
): string =>
  countStamp(
    db,
    `SELECT COUNT(*) AS count, MAX(updated_at) AS updatedAt
     FROM workout_sessions
     WHERE person_id = ?
       AND (? IS NULL OR date >= ?)
       AND (? IS NULL OR date <= ?)`,
    [personId, from, from, to, to],
    [from, to],
  );

export const workoutStamp = (
  db: DB,
  personId: string,
  workoutId: string,
): string | null => {
  const row = db
    .prepare(
      `SELECT updated_at AS updatedAt FROM workout_sessions
       WHERE id = ? AND person_id = ?`,
    )
    .get(workoutId, personId) as { updatedAt: string } | undefined;

  return row ? stampEtag(row.updatedAt) : null;
};

export const goalStamp = (db: DB, personId: string): string =>
  countStamp(
    db,
    `SELECT COUNT(*) AS count, MAX(updated_at) AS updatedAt
     FROM nutrition_goals WHERE person_id = ?`,
    [personId],
  );

export const goalHistoryStamp = (db: DB, personId: string): string =>
  countStamp(
    db,
    `SELECT COUNT(*) AS count,
            MAX(valid_from || ':' || IFNULL(kcal,'') || ':' || IFNULL(protein,'')
                || ':' || IFNULL(fat,'') || ':' || IFNULL(carbs,'')) AS updatedAt
     FROM nutrition_goal_history WHERE person_id = ?`,
    [personId],
  );
