/** HTTP ETag / If-None-Match helpers for list endpoints. */
import type { Executor } from '../sql.ts';
import type { Context } from 'hono';

import { queryOne } from '../sql.ts';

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

const countStamp = async (
  client: Executor,
  sql: string,
  params: Array<string | number | bigint | null | undefined>,
  extra: Array<string | number | null | undefined> = [],
): Promise<string> => {
  const row = (await queryOne<{
    count: number | bigint;
    updatedAt: string | null;
  }>(client, sql, params))!;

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

export const peopleStamp = async (
  client: Executor,
  userId: string,
): Promise<string> =>
  await countStamp(
    client,
    `SELECT COUNT(*) AS count, MAX(updated_at) AS updatedAt
     FROM people WHERE user_id = ?`,
    [userId],
  );

export const personStamp = async (
  client: Executor,
  personId: string,
): Promise<string> =>
  await countStamp(
    client,
    `SELECT 1 AS count, updated_at AS updatedAt FROM people WHERE id = ?`,
    [personId],
  );

export const preferencesStamp = async (
  client: Executor,
  userId: string,
): Promise<string> =>
  await countStamp(
    client,
    `SELECT COUNT(*) AS count, MAX(key || ':' || value) AS updatedAt
     FROM user_preferences WHERE user_id = ?`,
    [userId],
  );

export const categoriesStamp = async (
  client: Executor,
  personId: string,
): Promise<string> =>
  await countStamp(
    client,
    `SELECT COUNT(*) AS count, p.updated_at AS updatedAt
     FROM people p
     LEFT JOIN activity_categories c ON c.person_id = p.id
     WHERE p.id = ?
     GROUP BY p.id`,
    [personId],
  );

export const diaryStamp = async (
  client: Executor,
  personId: string,
): Promise<string> =>
  await countStamp(
    client,
    `SELECT COUNT(*) AS count, MAX(updated_at) AS updatedAt
     FROM diary_entries WHERE person_id = ?`,
    [personId],
  );

export const workoutsStamp = async (
  client: Executor,
  personId: string,
  from: string | null,
  to: string | null,
): Promise<string> =>
  await countStamp(
    client,
    `SELECT COUNT(*) AS count, MAX(updated_at) AS updatedAt
     FROM workout_sessions
     WHERE person_id = ?
       AND (? IS NULL OR date >= ?)
       AND (? IS NULL OR date <= ?)`,
    [personId, from, from, to, to],
    [from, to],
  );

export const workoutStamp = async (
  client: Executor,
  personId: string,
  workoutId: string,
): Promise<string | null> => {
  const row = await queryOne<{ updatedAt: string }>(
    client,
    `SELECT updated_at AS updatedAt FROM workout_sessions
       WHERE id = ? AND person_id = ?`,
    [workoutId, personId],
  );

  return row ? stampEtag(row.updatedAt) : null;
};

export const goalStamp = async (
  client: Executor,
  personId: string,
): Promise<string> =>
  await countStamp(
    client,
    `SELECT COUNT(*) AS count, MAX(updated_at) AS updatedAt
     FROM nutrition_goals WHERE person_id = ?`,
    [personId],
  );

export const goalHistoryStamp = async (
  client: Executor,
  personId: string,
): Promise<string> =>
  await countStamp(
    client,
    `SELECT COUNT(*) AS count,
            MAX(valid_from || ':' || IFNULL(kcal,'') || ':' || IFNULL(protein,'')
                || ':' || IFNULL(fat,'') || ':' || IFNULL(carbs,'')) AS updatedAt
     FROM nutrition_goal_history WHERE person_id = ?`,
    [personId],
  );
