import type { ExerciseDataset } from '../shared/exerciseTokens.ts';
import type {
  IActivityCategory,
  IAllUserData,
  ICalendarEntries,
  ICalendarEntry,
  ICalendarNotes,
  IChatMessage,
  IPerson,
  IPersonInput,
  IRowData,
  IUserPreferences,
  IUserSettings,
} from '../shared/types.ts';
import type { Client, Transaction } from '@libsql/client';

import { randomUUID } from 'node:crypto';

import { resolveAge, saneLegacyAge } from '../shared/age.ts';
import { EXERCISE_DATASETS } from '../shared/exerciseTokens.ts';
import { isSqliteBusy, isTransientDbError } from './sqliteErrors.ts';
import { OWNER_USER_ID } from './users.ts';

/**
 * Direct async libsql client (`@libsql/client`):
 * every statement runs through `execute({ sql, args })` with positional `?`
 * binding, and the multi-statement writes below run in an explicit
 * `client.transaction('write')` transaction (see withWriteTx). SQL strings
 * and result shapes are unchanged from the facade version.
 */
type Executor = Client | Transaction;

type SqlValue = string | number | null;

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

/**
 * Retry like the old facade did: reads retry transient Turso errors, writes
 * retry only SQLITE_BUSY locks (a write that failed mid-flight must not be
 * applied twice). 4 attempts, 40 ms doubling backoff, as before.
 */
const withRetry = async <T>(
  fn: () => Promise<T>,
  shouldRetry: (error: unknown) => boolean,
): Promise<T> => {
  let last: unknown;
  for (let i = 0; i < 4; i++) {
    try {
      return await fn();
    } catch (error) {
      last = error;
      if (!shouldRetry(error) || i === 3) {
        throw error;
      }
      await sleep(40 * 2 ** i);
    }
  }

  throw last;
};

const queryAll = async <T>(
  exec: Executor,
  sql: string,
  args: SqlValue[],
): Promise<T[]> => {
  const result = await withRetry(
    () => exec.execute({ sql, args }),
    isTransientDbError,
  );

  return result.rows as unknown as T[];
};

const queryOne = async <T>(
  exec: Executor,
  sql: string,
  args: SqlValue[],
): Promise<T | undefined> => {
  const rows = await queryAll<T>(exec, sql, args);

  return rows[0];
};

/** Runs a write statement; returns the affected row count (facade `run().changes`). */
const runSql = async (
  exec: Executor,
  sql: string,
  args: SqlValue[],
): Promise<number> => {
  const result = await withRetry(
    () => exec.execute({ sql, args }),
    isSqliteBusy,
  );

  return result.rowsAffected;
};

/** Explicit write transaction: commit on success, rollback on any failure. */
const withWriteTx = async <T>(
  client: Client,
  fn: (tx: Transaction) => Promise<T>,
): Promise<T> => {
  const tx = await client.transaction('write');
  try {
    const result = await fn(tx);
    await tx.commit();

    return result;
  } catch (error) {
    await tx.rollback().catch(() => undefined);
    throw error;
  } finally {
    tx.close();
  }
};

const now = () => new Date().toISOString();

// People / settings

export const personExists = async (
  client: Executor,
  personId: string,
): Promise<boolean> =>
  !!(await queryOne(client, 'SELECT 1 FROM people WHERE id = ?', [personId]));

/** The person exists and belongs to this account. */
export const personOwnedBy = async (
  client: Executor,
  personId: string,
  userId: string,
): Promise<boolean> =>
  !!(await queryOne(
    client,
    'SELECT 1 FROM people WHERE id = ? AND user_id = ?',
    [personId, userId],
  ));

interface PersonListRow {
  id: string;
  is_owner: number;
  name: string;
  last_name: string;
  age: string;
  birth_date: string | null;
  height: string;
  sex: IUserSettings['sex'];
  avatar_url: string | null;
  activity: number | null;
  weight: string;
  exercise_collections: string | null;
  created_at: string;
}

const validExerciseCollections = (
  values: readonly unknown[],
): ExerciseDataset[] => {
  const valid = new Set<string>(EXERCISE_DATASETS);

  return [
    ...new Set(
      values.filter(
        (value): value is ExerciseDataset =>
          typeof value === 'string' && valid.has(value),
      ),
    ),
  ];
};

const parseExerciseCollections = (
  raw: string | null,
): ExerciseDataset[] | undefined => {
  if (raw === null) {
    return undefined;
  }
  try {
    const parsed: unknown = JSON.parse(raw);

    return Array.isArray(parsed) ? validExerciseCollections(parsed) : undefined;
  } catch {
    return undefined;
  }
};

const toPerson = (r: PersonListRow): IPerson => {
  const exerciseCollections = parseExerciseCollections(r.exercise_collections);

  return {
    id: r.id,
    isOwner: r.is_owner === 1,
    name: r.name,
    lastName: r.last_name ?? '',
    age: resolveAge(r.birth_date, r.age),
    birthDate: r.birth_date ?? null,
    height: r.height,
    sex: r.sex,
    activity: r.activity ?? null,
    weight: r.weight ?? '',
    createdAt: r.created_at,
    ...(r.avatar_url ? { avatarUrl: r.avatar_url } : {}),
    ...(exerciseCollections ? { exerciseCollections } : {}),
  };
};

const PERSON_COLUMNS =
  'id, is_owner, name, last_name, age, birth_date, height, sex, avatar_url, activity, weight, exercise_collections, created_at';

/** The account's own profile first, then its people in creation order. */
export const listPeople = async (
  client: Executor,
  userId: string,
): Promise<IPerson[]> =>
  (
    await queryAll<PersonListRow>(
      client,
      `SELECT ${PERSON_COLUMNS} FROM people WHERE user_id = ?
       ORDER BY is_owner DESC, created_at, rowid`,
      [userId],
    )
  ).map(toPerson);

/** Creates the account's main profile if it has none (e.g. a missed insert). */
export const ensureOwnerPerson = async (
  client: Executor,
  userId: string,
  name: string,
): Promise<void> => {
  await runSql(
    client,
    `INSERT INTO people (id, user_id, is_owner, name) VALUES (?, ?, 1, ?)
     ON CONFLICT DO NOTHING`,
    [randomUUID(), userId, name],
  );
};

export const getPerson = async (
  client: Executor,
  personId: string,
): Promise<IPerson | null> => {
  const row = await queryOne<PersonListRow>(
    client,
    `SELECT ${PERSON_COLUMNS} FROM people WHERE id = ?`,
    [personId],
  );

  return row ? toPerson(row) : null;
};

export const createPerson = async (
  client: Executor,
  userId: string,
  input: IPersonInput,
): Promise<IPerson> => {
  const id = randomUUID();
  await runSql(
    client,
    `INSERT INTO people (id, user_id, name, last_name, age, birth_date, height, sex, activity, weight, exercise_collections)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      userId,
      input.name?.trim() ?? '',
      input.lastName?.trim() ?? '',
      input.birthDate ? '' : (input.age ?? ''),
      input.birthDate || null,
      input.height ?? '',
      input.sex ?? '',
      input.activity ?? null,
      input.weight ?? '',
      input.exerciseCollections === undefined
        ? null
        : JSON.stringify(validExerciseCollections(input.exerciseCollections)),
    ],
  );

  return (await getPerson(client, id))!;
};

/**
 * Column updates for a profile write. `birthDate` (string or null) is
 * authoritative when sent. Older app builds only send `age`: a changed sane
 * age replaces the birth date (legacy age wins), an unchanged echo keeps it.
 */
const ageUpdate = async (
  exec: Executor,
  personId: string,
  birthDate: string | null | undefined,
  age: string | undefined,
): Promise<Array<[string, string | null]>> => {
  if (birthDate !== undefined) {
    if (birthDate) {
      return [['birth_date', birthDate]];
    }

    return age === undefined
      ? [['birth_date', null]]
      : [
          ['birth_date', null],
          ['age', saneLegacyAge(age) === null ? '' : age.trim()],
        ];
  }
  if (age === undefined) {
    return [];
  }
  const row = await queryOne<{ age: string; birth_date: string | null }>(
    exec,
    'SELECT age, birth_date FROM people WHERE id = ?',
    [personId],
  );
  if (!row) {
    return [];
  }
  const incoming = saneLegacyAge(age);
  if (
    incoming === null ||
    String(incoming) === resolveAge(row.birth_date, row.age)
  ) {
    return [];
  }

  return [
    ['birth_date', null],
    ['age', String(incoming)],
  ];
};

export const updatePerson = async (
  client: Executor,
  personId: string,
  input: IPersonInput,
): Promise<IPerson | null> => {
  const sets: string[] = [];
  const values: Array<string | number | null> = [];
  for (const [field, value] of [
    ['name', input.name !== undefined ? input.name.trim() : undefined],
    [
      'last_name',
      input.lastName !== undefined ? input.lastName.trim() : undefined,
    ],
    ['height', input.height],
    ['sex', input.sex],
    ['weight', input.weight],
  ] as const) {
    if (value !== undefined) {
      sets.push(`${field} = ?`);
      values.push(value);
    }
  }
  const ageFields = await ageUpdate(
    client,
    personId,
    input.birthDate,
    input.age,
  );
  for (const [field, value] of ageFields) {
    sets.push(`${field} = ?`);
    values.push(value);
  }
  if (input.activity !== undefined) {
    sets.push('activity = ?');
    values.push(input.activity);
  }
  if (input.exerciseCollections !== undefined) {
    sets.push('exercise_collections = ?');
    values.push(
      JSON.stringify(validExerciseCollections(input.exerciseCollections)),
    );
  }
  if (sets.length > 0) {
    await runSql(
      client,
      `UPDATE people SET ${sets.join(', ')}, updated_at = ? WHERE id = ?`,
      [...values, now(), personId],
    );
  }

  return await getPerson(client, personId);
};

/** Deletes a non-owner person; their data goes with them (ON DELETE CASCADE). */
export const deletePerson = async (
  client: Executor,
  personId: string,
): Promise<void> => {
  await runSql(client, 'DELETE FROM people WHERE id = ? AND is_owner = 0', [
    personId,
  ]);
};

interface PersonRow {
  name: string;
  last_name: string;
  age: string;
  birth_date: string | null;
  height: string;
  sex: IUserSettings['sex'];
  avatar_url: string | null;
  activity: number | null;
  weight: string;
  exercise_collections: string | null;
}

export const getSettings = async (
  client: Executor,
  personId: string,
): Promise<IUserSettings | null> => {
  const row = await queryOne<PersonRow>(
    client,
    'SELECT name, last_name, age, birth_date, height, sex, avatar_url, activity, weight, exercise_collections FROM people WHERE id = ?',
    [personId],
  );

  if (!row) {
    return null;
  }

  const exerciseCollections = parseExerciseCollections(
    row.exercise_collections,
  );

  return {
    name: row.name,
    lastName: row.last_name ?? '',
    age: resolveAge(row.birth_date, row.age),
    birthDate: row.birth_date ?? null,
    height: row.height,
    sex: row.sex,
    activity: row.activity ?? null,
    weight: row.weight ?? '',
    ...(row.avatar_url ? { avatarUrl: row.avatar_url } : {}),
    ...(exerciseCollections ? { exerciseCollections } : {}),
  };
};

export const saveSettings = async (
  exec: Executor,
  personId: string,
  settings: IUserSettings,
): Promise<void> => {
  const ageFields = await ageUpdate(
    exec,
    personId,
    settings.birthDate,
    settings.age,
  );
  // Omitted = keep the stored selection (older clients send no field).
  const exerciseCollections =
    settings.exerciseCollections === undefined
      ? undefined
      : JSON.stringify(validExerciseCollections(settings.exerciseCollections));
  await runSql(
    exec,
    `UPDATE people
     SET name = ?, last_name = ?, height = ?, sex = ?, avatar_url = ?,
         activity = ?, weight = ?, updated_at = ?${ageFields
           .map(([field]) => `, ${field} = ?`)
           .join('')}${
           exerciseCollections === undefined ? '' : ', exercise_collections = ?'
         }
     WHERE id = ?`,
    [
      settings.name ?? '',
      settings.lastName ?? '',
      settings.height ?? '',
      settings.sex ?? '',
      settings.avatarUrl ?? null,
      settings.activity ?? null,
      settings.weight ?? '',
      now(),
      ...ageFields.map(([, value]) => value),
      ...(exerciseCollections === undefined ? [] : [exerciseCollections]),
      personId,
    ],
  );
};

// App preferences (per account UI)

// Aliased: libsql (Turso) names the column `KEY` (keyword) in result rows.
export const getPreferences = async (
  client: Executor,
  userId: string,
): Promise<IUserPreferences | null> => {
  const rows = await queryAll<{ key: string; value: string }>(
    client,
    'SELECT key AS "key", value FROM user_preferences WHERE user_id = ?',
    [userId],
  );

  if (rows.length === 0) {
    return null;
  }

  return Object.fromEntries(
    rows.map((r) => [r.key, JSON.parse(r.value)]),
  ) as IUserPreferences;
};

const savePreferencesTx = async (
  exec: Executor,
  userId: string,
  prefs: IUserPreferences,
): Promise<void> => {
  for (const [key, value] of Object.entries(prefs)) {
    await runSql(
      exec,
      `INSERT INTO user_preferences (user_id, key, value) VALUES (?, ?, ?)
     ON CONFLICT (user_id, key) DO UPDATE SET value = excluded.value`,
      [userId, key, JSON.stringify(value)],
    );
  }
};

export const savePreferences = async (
  client: Client,
  userId: string,
  prefs: IUserPreferences,
): Promise<void> => {
  await withWriteTx(client, (tx) => savePreferencesTx(tx, userId, prefs));
};

// Diary

interface DiaryRow {
  id: number;
  date: string;
  weight: number | null;
  source: 'app' | 'health';
  health_weight: number | null;
  kcal: number | null;
  protein: number | null;
  fat: number | null;
  carbs: number | null;
  completed: number;
  updated_at?: string;
}

const toDiary = (r: DiaryRow): IRowData => ({
  id: r.id,
  date: r.date,
  weight: r.weight,
  source: r.source === 'health' ? 'health' : 'app',
  healthWeight: r.health_weight,
  kcal: r.kcal,
  protein: r.protein,
  fat: r.fat,
  carbs: r.carbs,
  completed: r.completed === 1,
});

export const getDiary = async (
  client: Executor,
  personId: string,
): Promise<IRowData[]> =>
  (
    await queryAll<DiaryRow>(
      client,
      `SELECT id, date, weight, source, health_weight, kcal, protein, fat, carbs, completed
       FROM diary_entries WHERE person_id = ? ORDER BY date, id`,
      [personId],
    )
  ).map(toDiary);

const getDiaryRow = async (
  exec: Executor,
  personId: string,
  id: number,
): Promise<DiaryRow | undefined> =>
  queryOne<DiaryRow>(
    exec,
    `SELECT id, date, weight, source, health_weight, kcal, protein, fat, carbs, completed
     FROM diary_entries WHERE person_id = ? AND id = ?`,
    [personId, id],
  );

const nextDiaryId = async (
  exec: Executor,
  personId: string,
): Promise<number> => {
  const row = await queryOne<{ maxId: number | bigint }>(
    exec,
    'SELECT COALESCE(MAX(id), 0) AS maxId FROM diary_entries WHERE person_id = ?',
    [personId],
  );

  return Number(row!.maxId) + 1;
};

/** Fields omitted on an existing row are left unchanged. */
export interface IDiaryPatch {
  id?: number;
  date: string;
  weight?: number | null;
  source?: 'app' | 'health';
  healthWeight?: number | null;
  kcal?: number | null;
  protein?: number | null;
  fat?: number | null;
  carbs?: number | null;
  completed?: boolean;
}

/** Merge a patch onto an existing diary row (or a new id) in memory. */
const applyDiaryPatch = (
  current: DiaryRow | undefined,
  patch: IDiaryPatch,
  id: number,
): DiaryRow => {
  const date = patch.date.split('T')[0];
  let weight =
    patch.weight !== undefined ? patch.weight : (current?.weight ?? null);
  let healthWeight =
    patch.healthWeight !== undefined
      ? patch.healthWeight
      : (current?.health_weight ?? null);
  let source: 'app' | 'health' =
    current?.source === 'health' ? 'health' : 'app';

  if (patch.source === 'health') {
    // An import must not overwrite a value the user entered in the app.
    if (source === 'app' && current?.weight != null) {
      const incoming = patch.healthWeight ?? patch.weight;
      if (
        incoming != null &&
        current.health_weight == null &&
        Math.abs((current.weight ?? 0) - incoming) < 0.05
      ) {
        // Same number as a previous untagged import: treat it as Health.
        source = 'health';
        healthWeight = incoming;
      } else if (incoming != null) {
        healthWeight = incoming;
      }
    } else {
      source = 'health';
      if (patch.healthWeight !== undefined) {
        healthWeight = patch.healthWeight;
      }
      if (patch.weight !== undefined) {
        weight = patch.weight;
      } else if (weight == null && healthWeight != null) {
        weight = healthWeight;
      }
    }
  } else if (patch.source === 'app' || patch.weight !== undefined) {
    if (patch.weight !== undefined) {
      weight = patch.weight;
    }
    if (patch.weight != null) {
      source = 'app';
    } else if (healthWeight != null) {
      source = 'health';
      weight = healthWeight;
    }
  }

  return {
    id,
    date,
    weight,
    source,
    health_weight: healthWeight,
    kcal: patch.kcal !== undefined ? patch.kcal : (current?.kcal ?? null),
    protein:
      patch.protein !== undefined ? patch.protein : (current?.protein ?? null),
    fat: patch.fat !== undefined ? patch.fat : (current?.fat ?? null),
    carbs: patch.carbs !== undefined ? patch.carbs : (current?.carbs ?? null),
    completed:
      patch.completed !== undefined
        ? patch.completed
          ? 1
          : 0
        : (current?.completed ?? 0),
  };
};

const writeDiaryRow = async (
  exec: Executor,
  personId: string,
  row: DiaryRow,
): Promise<void> => {
  await runSql(
    exec,
    `INSERT INTO diary_entries
       (person_id, id, date, weight, source, health_weight, kcal, protein, fat, carbs, completed, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
     ON CONFLICT(person_id, id) DO UPDATE SET
       date = excluded.date,
       weight = excluded.weight,
       source = excluded.source,
       health_weight = excluded.health_weight,
       kcal = excluded.kcal,
       protein = excluded.protein,
       fat = excluded.fat,
       carbs = excluded.carbs,
       completed = excluded.completed,
       updated_at = excluded.updated_at`,
    [
      personId,
      row.id,
      row.date,
      row.weight,
      row.source,
      row.health_weight,
      row.kcal,
      row.protein,
      row.fat,
      row.carbs,
      row.completed,
    ],
  );
};

export const upsertDiaryEntry = async (
  client: Executor,
  personId: string,
  patch: IDiaryPatch,
): Promise<IRowData> => {
  const date = patch.date.split('T')[0];
  let current =
    patch.id && patch.id > 0
      ? await getDiaryRow(client, personId, patch.id)
      : undefined;

  if (!current && !(patch.id && patch.id > 0)) {
    const found = await queryOne<{ id: number }>(
      client,
      `SELECT id FROM diary_entries
       WHERE person_id = ? AND date = ?
       ORDER BY id DESC LIMIT 1`,
      [personId, date],
    );
    if (found) {
      current = await getDiaryRow(client, personId, found.id);
    }
  }

  const id =
    current?.id ??
    (patch.id && patch.id > 0 ? patch.id : await nextDiaryId(client, personId));

  await writeDiaryRow(client, personId, applyDiaryPatch(current, patch, id));

  const saved = await getDiaryRow(client, personId, id);
  if (!saved) {
    throw new Error('Failed to save diary entry');
  }

  return toDiary(saved);
};

/** Save many diary patches in one transaction (Health import). Idempotent by date. */
export const upsertDiaryEntries = async (
  client: Client,
  personId: string,
  patches: IDiaryPatch[],
): Promise<IRowData[]> =>
  withWriteTx(client, async (tx) => {
    const existing = await queryAll<DiaryRow>(
      tx,
      `SELECT id, date, weight, source, health_weight, kcal, protein, fat, carbs, completed
       FROM diary_entries WHERE person_id = ?`,
      [personId],
    );
    const byId = new Map(existing.map((row) => [row.id, row]));
    const byDate = new Map<string, DiaryRow>();
    for (const row of existing) {
      const previous = byDate.get(row.date);
      if (!previous || previous.id < row.id) {
        byDate.set(row.date, row);
      }
    }

    let nextId = await nextDiaryId(tx, personId);
    const written: IRowData[] = [];
    for (const patch of patches) {
      const date = patch.date.split('T')[0];
      const current =
        patch.id && patch.id > 0 ? byId.get(patch.id) : byDate.get(date);
      const id =
        current?.id ?? (patch.id && patch.id > 0 ? patch.id : nextId++);
      const row = applyDiaryPatch(current, { ...patch, date }, id);
      await writeDiaryRow(tx, personId, row);
      byId.set(id, row);
      const previous = byDate.get(row.date);
      if (!previous || previous.id <= id) {
        byDate.set(row.date, row);
      }
      written.push(toDiary(row));
    }

    return written;
  });

export const deleteDiaryEntry = async (
  client: Executor,
  personId: string,
  id: number,
): Promise<boolean> => {
  const changes = await runSql(
    client,
    'DELETE FROM diary_entries WHERE person_id = ? AND id = ?',
    [personId, id],
  );

  return changes > 0;
};

const replaceDiaryTx = async (
  exec: Executor,
  personId: string,
  rows: IRowData[],
): Promise<void> => {
  const previous = await queryAll<{
    id: number;
    date: string;
    source: string;
    health_weight: number | null;
  }>(
    exec,
    `SELECT id, date, source, health_weight FROM diary_entries WHERE person_id = ?`,
    [personId],
  );
  const previousById = new Map(previous.map((row) => [row.id, row]));
  const previousByDate = new Map(previous.map((row) => [row.date, row]));

  await runSql(exec, 'DELETE FROM diary_entries WHERE person_id = ?', [
    personId,
  ]);
  for (const r of rows) {
    const date = r.date.split('T')[0];
    const prev = previousById.get(r.id) ?? previousByDate.get(date);
    const source =
      r.source === 'health' || r.source === 'app'
        ? r.source
        : prev?.source === 'health'
          ? 'health'
          : 'app';
    const healthWeight =
      r.healthWeight !== undefined
        ? r.healthWeight
        : (prev?.health_weight ?? null);
    await runSql(
      exec,
      `INSERT INTO diary_entries
       (person_id, id, date, weight, source, health_weight, kcal, protein, fat, carbs, completed, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`,
      [
        personId,
        r.id,
        date,
        r.weight ?? null,
        source,
        healthWeight,
        r.kcal ?? null,
        r.protein ?? null,
        r.fat ?? null,
        r.carbs ?? null,
        r.completed ? 1 : 0,
      ],
    );
  }
};

/** Replace the whole diary of a person (the client saves the full table). */
export const replaceDiary = async (
  client: Client,
  personId: string,
  rows: IRowData[],
): Promise<void> => {
  await withWriteTx(client, (tx) => replaceDiaryTx(tx, personId, rows));
};

// Activity categories

interface CategoryRow {
  id: string;
  icon: string;
  name: string;
  color: string;
  archived: number;
}

/** Returns null while categories were never saved (client seeds defaults). */
export const getCategories = async (
  client: Executor,
  personId: string,
): Promise<IActivityCategory[] | null> => {
  const person = await queryOne<{ categories_initialized: number }>(
    client,
    'SELECT categories_initialized FROM people WHERE id = ?',
    [personId],
  );

  if (!person || person.categories_initialized === 0) {
    return null;
  }

  return (
    await queryAll<CategoryRow>(
      client,
      `SELECT id, icon, name, color, archived FROM activity_categories
       WHERE person_id = ? ORDER BY sort_index`,
      [personId],
    )
  ).map(({ archived, ...c }) => ({
    ...c,
    ...(archived ? { archived: true } : {}),
  }));
};

const replaceCategoriesTx = async (
  exec: Executor,
  personId: string,
  categories: IActivityCategory[],
): Promise<void> => {
  await runSql(exec, 'DELETE FROM activity_categories WHERE person_id = ?', [
    personId,
  ]);
  for (const [i, c] of categories.entries()) {
    await runSql(
      exec,
      `INSERT INTO activity_categories
       (person_id, id, icon, name, color, archived, sort_index)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [personId, c.id, c.icon, c.name, c.color, c.archived ? 1 : 0, i],
    );
  }
  await runSql(
    exec,
    'UPDATE people SET categories_initialized = 1, updated_at = ? WHERE id = ?',
    [now(), personId],
  );
};

export const replaceCategories = async (
  client: Client,
  personId: string,
  categories: IActivityCategory[],
): Promise<void> => {
  await withWriteTx(client, (tx) =>
    replaceCategoriesTx(tx, personId, categories),
  );
};

// Calendar entries

interface EntryRow {
  id: string;
  date: string;
  type: ICalendarEntry['type'];
  activity_id: string | null;
  name: string | null;
  icon: string | null;
  color: string | null;
  time: string | null;
  time_end: string | null;
  note: string | null;
}

const toEntry = (r: EntryRow): ICalendarEntry => ({
  id: r.id,
  type: r.type,
  time: r.time,
  ...(r.activity_id != null ? { activityId: r.activity_id } : {}),
  ...(r.name != null ? { name: r.name } : {}),
  ...(r.icon != null ? { icon: r.icon } : {}),
  ...(r.color != null ? { color: r.color } : {}),
  ...(r.time_end != null ? { timeEnd: r.time_end } : {}),
  ...(r.note != null ? { note: r.note } : {}),
});

export const getCalendarEntries = async (
  client: Executor,
  personId: string,
  from: string | null = null,
  to: string | null = null,
): Promise<ICalendarEntries> => {
  const rows = await queryAll<EntryRow>(
    client,
    `SELECT id, date, type, activity_id, name, icon, color, time, time_end, note
     FROM calendar_entries WHERE person_id = ?
       AND (? IS NULL OR date >= ?) AND (? IS NULL OR date <= ?)
     ORDER BY date, rowid`,
    [personId, from, from, to, to],
  );

  const result: ICalendarEntries = {};
  for (const r of rows) {
    (result[r.date] ??= {})[r.id] = toEntry(r);
  }

  return result;
};

const insertEntry = async (
  exec: Executor,
  personId: string,
  date: string,
  entry: ICalendarEntry,
): Promise<void> => {
  await runSql(
    exec,
    `INSERT INTO calendar_entries
       (person_id, id, date, type, activity_id, name, icon, color, time, time_end, note)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      personId,
      entry.id,
      date,
      entry.type,
      entry.activityId ?? null,
      entry.name ?? null,
      entry.icon ?? null,
      entry.color ?? null,
      entry.time ?? null,
      entry.timeEnd ?? null,
      entry.note?.trim() ? entry.note.trim() : null,
    ],
  );
};

export const createCalendarEntry = async (
  client: Executor,
  personId: string,
  date: string,
  data: Omit<ICalendarEntry, 'id'>,
): Promise<ICalendarEntry> => {
  const entry: ICalendarEntry = { ...data, id: randomUUID() };
  await insertEntry(client, personId, date, entry);

  return entry;
};

export const updateCalendarEntry = async (
  client: Executor,
  personId: string,
  entryId: string,
  patch: { note?: string; time?: string | null; timeEnd?: string | null },
): Promise<boolean> => {
  const sets: string[] = [];
  const values: (string | null)[] = [];

  if (patch.note !== undefined) {
    sets.push('note = ?');
    values.push(patch.note.trim() ? patch.note.trim() : null);
  }
  if (patch.time !== undefined) {
    sets.push('time = ?');
    values.push(patch.time);
  }
  if (patch.timeEnd !== undefined) {
    sets.push('time_end = ?');
    values.push(patch.timeEnd);
  }
  if (sets.length === 0) {
    return await personExists(client, personId);
  }

  const changes = await runSql(
    client,
    `UPDATE calendar_entries SET ${sets.join(', ')} WHERE person_id = ? AND id = ?`,
    [...values, personId, entryId],
  );

  return changes > 0;
};

export const deleteCalendarEntry = async (
  client: Executor,
  personId: string,
  entryId: string,
): Promise<void> => {
  await runSql(
    client,
    'DELETE FROM calendar_entries WHERE person_id = ? AND id = ?',
    [personId, entryId],
  );
};

// Calendar notes

export const getCalendarNotes = async (
  client: Executor,
  personId: string,
  from: string | null = null,
  to: string | null = null,
): Promise<ICalendarNotes> => {
  const rows = await queryAll<{ date: string; note: string }>(
    client,
    `SELECT date, note FROM calendar_notes WHERE person_id = ?
       AND (? IS NULL OR date >= ?) AND (? IS NULL OR date <= ?)
     ORDER BY date`,
    [personId, from, from, to, to],
  );

  return Object.fromEntries(rows.map((r) => [r.date, r.note]));
};

export const saveCalendarNote = async (
  exec: Executor,
  personId: string,
  date: string,
  note: string,
): Promise<void> => {
  if (!note.trim()) {
    await runSql(
      exec,
      'DELETE FROM calendar_notes WHERE person_id = ? AND date = ?',
      [personId, date],
    );

    return;
  }
  await runSql(
    exec,
    `INSERT INTO calendar_notes (person_id, date, note) VALUES (?, ?, ?)
     ON CONFLICT (person_id, date) DO UPDATE SET note = excluded.note`,
    [personId, date, note.trim()],
  );
};

// Chat messages

interface MessageRow {
  role: string;
  parts: string;
  attached_dataset: string | null;
  provider: string | null;
  model: string | null;
}

export const getMessages = async (
  client: Executor,
  personId: string,
): Promise<IChatMessage[]> =>
  (
    await queryAll<MessageRow>(
      client,
      `SELECT role, parts, attached_dataset, provider, model FROM chat_messages
     WHERE person_id = ? ORDER BY sort_index, id`,
      [personId],
    )
  ).map((r) => {
    const stored = JSON.parse(r.parts) as Array<{
      text: string;
      proposedPlan?: IChatMessage['proposedPlan'];
    }>;
    const proposedPlan = stored[0]?.proposedPlan;
    const parts = stored.map((part) => ({
      text: part.text,
    }));

    return {
      role: r.role,
      parts: parts as IChatMessage['parts'],
      ...(r.attached_dataset
        ? { attachedDataset: JSON.parse(r.attached_dataset) as unknown[] }
        : {}),
      ...(r.provider ? { provider: r.provider } : {}),
      ...(r.model ? { model: r.model } : {}),
      ...(proposedPlan ? { proposedPlan } : {}),
    };
  });

const replaceMessagesTx = async (
  exec: Executor,
  personId: string,
  messages: IChatMessage[],
): Promise<void> => {
  await runSql(exec, 'DELETE FROM chat_messages WHERE person_id = ?', [
    personId,
  ]);
  for (const [i, m] of messages.entries()) {
    await runSql(
      exec,
      `INSERT INTO chat_messages (person_id, role, parts, attached_dataset, sort_index, provider, model)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        personId,
        m.role,
        JSON.stringify(
          m.proposedPlan
            ? [
                {
                  ...(m.parts?.[0] ?? { text: '' }),
                  proposedPlan: m.proposedPlan,
                },
                ...(m.parts ?? []).slice(1),
              ]
            : (m.parts ?? []),
        ),
        m.attachedDataset ? JSON.stringify(m.attachedDataset) : null,
        i,
        typeof m.provider === 'string' ? m.provider.slice(0, 20) : null,
        typeof m.model === 'string' ? m.model.slice(0, 100) : null,
      ],
    );
  }
};

/** Replace the whole chat history of a person (the client saves the full list). */
export const replaceMessages = async (
  client: Client,
  personId: string,
  messages: IChatMessage[],
): Promise<void> => {
  await withWriteTx(client, (tx) => replaceMessagesTx(tx, personId, messages));
};

// Import (used by scripts/import-owner-export.ts)

export const importPersonData = async (
  client: Client,
  personId: string,
  data: Partial<IAllUserData>,
): Promise<void> => {
  await withWriteTx(client, async (tx) => {
    if (data.settings) {
      await saveSettings(tx, personId, data.settings);
    }
    if (data.preferences) {
      await savePreferencesTx(tx, OWNER_USER_ID, data.preferences);
    }
    if (data.messages) {
      await replaceMessagesTx(tx, personId, data.messages);
    }
    if (data.data) {
      await replaceDiaryTx(tx, personId, data.data);
    }
    if (data.calendarEntries) {
      await runSql(tx, 'DELETE FROM calendar_entries WHERE person_id = ?', [
        personId,
      ]);
      for (const [date, entries] of Object.entries(data.calendarEntries)) {
        for (const [key, entry] of Object.entries(entries)) {
          await insertEntry(tx, personId, date, {
            ...entry,
            id: entry.id ?? key,
          });
        }
      }
    }
    if (data.calendarNotes) {
      await runSql(tx, 'DELETE FROM calendar_notes WHERE person_id = ?', [
        personId,
      ]);
      for (const [date, note] of Object.entries(data.calendarNotes)) {
        await saveCalendarNote(tx, personId, date, note);
      }
    }
    if (data.activityCategories) {
      await replaceCategoriesTx(tx, personId, data.activityCategories);
    }
  });
};
