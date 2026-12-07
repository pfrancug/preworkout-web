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
import type { DB } from './db.ts';

import { randomUUID } from 'node:crypto';

import { resolveAge, saneLegacyAge } from '../shared/age.ts';
import { OWNER_USER_ID } from './users.ts';

const now = () => new Date().toISOString();

// People / settings

export const personExists = (db: DB, personId: string): boolean =>
  !!db.prepare('SELECT 1 FROM people WHERE id = ?').get(personId);

/** The person exists and belongs to this account. */
export const personOwnedBy = (
  db: DB,
  personId: string,
  userId: string,
): boolean =>
  !!db
    .prepare('SELECT 1 FROM people WHERE id = ? AND user_id = ?')
    .get(personId, userId);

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
  created_at: string;
}

const toPerson = (r: PersonListRow): IPerson => ({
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
});

const PERSON_COLUMNS =
  'id, is_owner, name, last_name, age, birth_date, height, sex, avatar_url, activity, weight, created_at';

/** The account's own profile first, then its people in creation order. */
export const listPeople = (db: DB, userId: string): IPerson[] =>
  (
    db
      .prepare(
        `SELECT ${PERSON_COLUMNS} FROM people WHERE user_id = ?
         ORDER BY is_owner DESC, created_at, rowid`,
      )
      .all(userId) as PersonListRow[]
  ).map(toPerson);

/** Creates the account's main profile if it has none (e.g. a missed insert). */
export const ensureOwnerPerson = (
  db: DB,
  userId: string,
  name: string,
): void => {
  db.prepare(
    `INSERT INTO people (id, user_id, is_owner, name) VALUES (?, ?, 1, ?)
     ON CONFLICT DO NOTHING`,
  ).run(randomUUID(), userId, name);
};

export const getPerson = (db: DB, personId: string): IPerson | null => {
  const row = db
    .prepare(`SELECT ${PERSON_COLUMNS} FROM people WHERE id = ?`)
    .get(personId) as PersonListRow | undefined;

  return row ? toPerson(row) : null;
};

export const createPerson = (
  db: DB,
  userId: string,
  input: IPersonInput,
): IPerson => {
  const id = randomUUID();
  db.prepare(
    `INSERT INTO people (id, user_id, name, last_name, age, birth_date, height, sex, activity, weight)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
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
  );

  return getPerson(db, id)!;
};

/**
 * Column updates for a profile write. `birthDate` (string or null) is
 * authoritative when sent. Older app builds only send `age`: a changed sane
 * age replaces the birth date (legacy age wins), an unchanged echo keeps it.
 */
const ageUpdate = (
  db: DB,
  personId: string,
  birthDate: string | null | undefined,
  age: string | undefined,
): Array<[string, string | null]> => {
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
  const row = db
    .prepare('SELECT age, birth_date FROM people WHERE id = ?')
    .get(personId) as { age: string; birth_date: string | null } | undefined;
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

export const updatePerson = (
  db: DB,
  personId: string,
  input: IPersonInput,
): IPerson | null => {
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
  const ageFields = ageUpdate(db, personId, input.birthDate, input.age);
  for (const [field, value] of ageFields) {
    sets.push(`${field} = ?`);
    values.push(value);
  }
  if (input.activity !== undefined) {
    sets.push('activity = ?');
    values.push(input.activity);
  }
  if (sets.length > 0) {
    db.prepare(
      `UPDATE people SET ${sets.join(', ')}, updated_at = ? WHERE id = ?`,
    ).run(...values, now(), personId);
  }

  return getPerson(db, personId);
};

/** Deletes a non-owner person; their data goes with them (ON DELETE CASCADE). */
export const deletePerson = (db: DB, personId: string): void => {
  db.prepare('DELETE FROM people WHERE id = ? AND is_owner = 0').run(personId);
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
}

export const getSettings = (db: DB, personId: string): IUserSettings | null => {
  const row = db
    .prepare(
      'SELECT name, last_name, age, birth_date, height, sex, avatar_url, activity, weight FROM people WHERE id = ?',
    )
    .get(personId) as PersonRow | undefined;

  if (!row) {
    return null;
  }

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
  };
};

export const saveSettings = (
  db: DB,
  personId: string,
  settings: IUserSettings,
): void => {
  const ageFields = ageUpdate(db, personId, settings.birthDate, settings.age);
  db.prepare(
    `UPDATE people
     SET name = ?, last_name = ?, height = ?, sex = ?, avatar_url = ?,
         activity = ?, weight = ?, updated_at = ?${ageFields
           .map(([field]) => `, ${field} = ?`)
           .join('')}
     WHERE id = ?`,
  ).run(
    settings.name ?? '',
    settings.lastName ?? '',
    settings.height ?? '',
    settings.sex ?? '',
    settings.avatarUrl ?? null,
    settings.activity ?? null,
    settings.weight ?? '',
    now(),
    ...ageFields.map(([, value]) => value),
    personId,
  );
};

// App preferences (per account UI)

// Aliased: libsql (Turso) names the column `KEY` (keyword) in result rows.
export const getPreferences = (
  db: DB,
  userId: string,
): IUserPreferences | null => {
  const rows = db
    .prepare(
      'SELECT key AS "key", value FROM user_preferences WHERE user_id = ?',
    )
    .all(userId) as {
    key: string;
    value: string;
  }[];

  if (rows.length === 0) {
    return null;
  }

  return Object.fromEntries(
    rows.map((r) => [r.key, JSON.parse(r.value)]),
  ) as IUserPreferences;
};

export const savePreferences = (
  db: DB,
  userId: string,
  prefs: IUserPreferences,
): void => {
  const upsert = db.prepare(
    `INSERT INTO user_preferences (user_id, key, value) VALUES (?, ?, ?)
     ON CONFLICT (user_id, key) DO UPDATE SET value = excluded.value`,
  );
  db.transaction(() => {
    for (const [key, value] of Object.entries(prefs)) {
      upsert.run(userId, key, JSON.stringify(value));
    }
  })();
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

export const getDiary = (db: DB, personId: string): IRowData[] =>
  (
    db
      .prepare(
        `SELECT id, date, weight, source, health_weight, kcal, protein, fat, carbs, completed
         FROM diary_entries WHERE person_id = ? ORDER BY date, id`,
      )
      .all(personId) as DiaryRow[]
  ).map(toDiary);

const getDiaryRow = (
  db: DB,
  personId: string,
  id: number,
): DiaryRow | undefined =>
  db
    .prepare(
      `SELECT id, date, weight, source, health_weight, kcal, protein, fat, carbs, completed
       FROM diary_entries WHERE person_id = ? AND id = ?`,
    )
    .get(personId, id) as DiaryRow | undefined;

const nextDiaryId = (db: DB, personId: string): number => {
  const row = db
    .prepare(
      'SELECT COALESCE(MAX(id), 0) AS maxId FROM diary_entries WHERE person_id = ?',
    )
    .get(personId) as { maxId: number | bigint };

  return Number(row.maxId) + 1;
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

const writeDiaryRow = (db: DB, personId: string, row: DiaryRow): void => {
  db.prepare(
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
  ).run(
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
  );
};

export const upsertDiaryEntry = (
  db: DB,
  personId: string,
  patch: IDiaryPatch,
): IRowData => {
  const date = patch.date.split('T')[0];
  let current =
    patch.id && patch.id > 0 ? getDiaryRow(db, personId, patch.id) : undefined;

  if (!current && !(patch.id && patch.id > 0)) {
    const found = db
      .prepare(
        `SELECT id FROM diary_entries
         WHERE person_id = ? AND date = ?
         ORDER BY id DESC LIMIT 1`,
      )
      .get(personId, date) as { id: number } | undefined;
    if (found) {
      current = getDiaryRow(db, personId, found.id);
    }
  }

  const id =
    current?.id ??
    (patch.id && patch.id > 0 ? patch.id : nextDiaryId(db, personId));

  writeDiaryRow(db, personId, applyDiaryPatch(current, patch, id));

  const saved = getDiaryRow(db, personId, id);
  if (!saved) {
    throw new Error('Failed to save diary entry');
  }

  return toDiary(saved);
};

/** Save many diary patches in one transaction (Health import). Idempotent by date. */
export const upsertDiaryEntries = (
  db: DB,
  personId: string,
  patches: IDiaryPatch[],
): IRowData[] =>
  db.transaction(() => {
    const existing = db
      .prepare(
        `SELECT id, date, weight, source, health_weight, kcal, protein, fat, carbs, completed
         FROM diary_entries WHERE person_id = ?`,
      )
      .all(personId) as DiaryRow[];
    const byId = new Map(existing.map((row) => [row.id, row]));
    const byDate = new Map<string, DiaryRow>();
    for (const row of existing) {
      const previous = byDate.get(row.date);
      if (!previous || previous.id < row.id) {
        byDate.set(row.date, row);
      }
    }

    let nextId = nextDiaryId(db, personId);
    const written: IRowData[] = [];
    for (const patch of patches) {
      const date = patch.date.split('T')[0];
      const current =
        patch.id && patch.id > 0 ? byId.get(patch.id) : byDate.get(date);
      const id =
        current?.id ?? (patch.id && patch.id > 0 ? patch.id : nextId++);
      const row = applyDiaryPatch(current, { ...patch, date }, id);
      writeDiaryRow(db, personId, row);
      byId.set(id, row);
      const previous = byDate.get(row.date);
      if (!previous || previous.id <= id) {
        byDate.set(row.date, row);
      }
      written.push(toDiary(row));
    }

    return written;
  })();

export const deleteDiaryEntry = (
  db: DB,
  personId: string,
  id: number,
): boolean => {
  const result = db
    .prepare('DELETE FROM diary_entries WHERE person_id = ? AND id = ?')
    .run(personId, id);

  return result.changes > 0;
};

/** Replace the whole diary of a person (the client saves the full table). */
export const replaceDiary = (
  db: DB,
  personId: string,
  rows: IRowData[],
): void => {
  const previous = db
    .prepare(
      `SELECT id, date, source, health_weight FROM diary_entries WHERE person_id = ?`,
    )
    .all(personId) as {
    id: number;
    date: string;
    source: string;
    health_weight: number | null;
  }[];
  const previousById = new Map(previous.map((row) => [row.id, row]));
  const previousByDate = new Map(previous.map((row) => [row.date, row]));

  const insert = db.prepare(
    `INSERT INTO diary_entries
       (person_id, id, date, weight, source, health_weight, kcal, protein, fat, carbs, completed, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`,
  );
  db.transaction(() => {
    db.prepare('DELETE FROM diary_entries WHERE person_id = ?').run(personId);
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
      insert.run(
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
      );
    }
  })();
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
export const getCategories = (
  db: DB,
  personId: string,
): IActivityCategory[] | null => {
  const person = db
    .prepare('SELECT categories_initialized FROM people WHERE id = ?')
    .get(personId) as { categories_initialized: number } | undefined;

  if (!person || person.categories_initialized === 0) {
    return null;
  }

  return (
    db
      .prepare(
        `SELECT id, icon, name, color, archived FROM activity_categories
         WHERE person_id = ? ORDER BY sort_index`,
      )
      .all(personId) as CategoryRow[]
  ).map(({ archived, ...c }) => ({
    ...c,
    ...(archived ? { archived: true } : {}),
  }));
};

export const replaceCategories = (
  db: DB,
  personId: string,
  categories: IActivityCategory[],
): void => {
  const insert = db.prepare(
    `INSERT INTO activity_categories
       (person_id, id, icon, name, color, archived, sort_index)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );
  db.transaction(() => {
    db.prepare('DELETE FROM activity_categories WHERE person_id = ?').run(
      personId,
    );
    categories.forEach((c, i) => {
      insert.run(
        personId,
        c.id,
        c.icon,
        c.name,
        c.color,
        c.archived ? 1 : 0,
        i,
      );
    });
    db.prepare(
      'UPDATE people SET categories_initialized = 1, updated_at = ? WHERE id = ?',
    ).run(now(), personId);
  })();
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

export const getCalendarEntries = (
  db: DB,
  personId: string,
  from: string | null = null,
  to: string | null = null,
): ICalendarEntries => {
  const rows = db
    .prepare(
      `SELECT id, date, type, activity_id, name, icon, color, time, time_end, note
       FROM calendar_entries WHERE person_id = ?
         AND (? IS NULL OR date >= ?) AND (? IS NULL OR date <= ?)
       ORDER BY date, rowid`,
    )
    .all(personId, from, from, to, to) as EntryRow[];

  const result: ICalendarEntries = {};
  for (const r of rows) {
    (result[r.date] ??= {})[r.id] = toEntry(r);
  }

  return result;
};

const insertEntry = (
  db: DB,
  personId: string,
  date: string,
  entry: ICalendarEntry,
): void => {
  db.prepare(
    `INSERT INTO calendar_entries
       (person_id, id, date, type, activity_id, name, icon, color, time, time_end, note)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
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
  );
};

export const createCalendarEntry = (
  db: DB,
  personId: string,
  date: string,
  data: Omit<ICalendarEntry, 'id'>,
): ICalendarEntry => {
  const entry: ICalendarEntry = { ...data, id: randomUUID() };
  insertEntry(db, personId, date, entry);

  return entry;
};

export const updateCalendarEntry = (
  db: DB,
  personId: string,
  entryId: string,
  patch: { note?: string; time?: string | null; timeEnd?: string | null },
): boolean => {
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
    return personExists(db, personId);
  }

  const result = db
    .prepare(
      `UPDATE calendar_entries SET ${sets.join(', ')} WHERE person_id = ? AND id = ?`,
    )
    .run(...values, personId, entryId);

  return result.changes > 0;
};

export const deleteCalendarEntry = (
  db: DB,
  personId: string,
  entryId: string,
): void => {
  db.prepare('DELETE FROM calendar_entries WHERE person_id = ? AND id = ?').run(
    personId,
    entryId,
  );
};

// Calendar notes

export const getCalendarNotes = (
  db: DB,
  personId: string,
  from: string | null = null,
  to: string | null = null,
): ICalendarNotes =>
  Object.fromEntries(
    (
      db
        .prepare(
          `SELECT date, note FROM calendar_notes WHERE person_id = ?
             AND (? IS NULL OR date >= ?) AND (? IS NULL OR date <= ?)
           ORDER BY date`,
        )
        .all(personId, from, from, to, to) as { date: string; note: string }[]
    ).map((r) => [r.date, r.note]),
  );

export const saveCalendarNote = (
  db: DB,
  personId: string,
  date: string,
  note: string,
): void => {
  if (!note.trim()) {
    db.prepare(
      'DELETE FROM calendar_notes WHERE person_id = ? AND date = ?',
    ).run(personId, date);

    return;
  }
  db.prepare(
    `INSERT INTO calendar_notes (person_id, date, note) VALUES (?, ?, ?)
     ON CONFLICT (person_id, date) DO UPDATE SET note = excluded.note`,
  ).run(personId, date, note.trim());
};

// Chat messages

interface MessageRow {
  role: string;
  parts: string;
  attached_dataset: string | null;
  provider: string | null;
  model: string | null;
}

export const getMessages = (db: DB, personId: string): IChatMessage[] =>
  (
    db
      .prepare(
        `SELECT role, parts, attached_dataset, provider, model FROM chat_messages
         WHERE person_id = ? ORDER BY sort_index, id`,
      )
      .all(personId) as MessageRow[]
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

/** Replace the whole chat history of a person (the client saves the full list). */
export const replaceMessages = (
  db: DB,
  personId: string,
  messages: IChatMessage[],
): void => {
  const insert = db.prepare(
    `INSERT INTO chat_messages (person_id, role, parts, attached_dataset, sort_index, provider, model)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );
  db.transaction(() => {
    db.prepare('DELETE FROM chat_messages WHERE person_id = ?').run(personId);
    messages.forEach((m, i) => {
      insert.run(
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
      );
    });
  })();
};

// Import (used by scripts/import-owner-export.ts)

export const importPersonData = (
  db: DB,
  personId: string,
  data: Partial<IAllUserData>,
): void => {
  db.transaction(() => {
    if (data.settings) {
      saveSettings(db, personId, data.settings);
    }
    if (data.preferences) {
      savePreferences(db, OWNER_USER_ID, data.preferences);
    }
    if (data.messages) {
      replaceMessages(db, personId, data.messages);
    }
    if (data.data) {
      replaceDiary(db, personId, data.data);
    }
    if (data.calendarEntries) {
      db.prepare('DELETE FROM calendar_entries WHERE person_id = ?').run(
        personId,
      );
      for (const [date, entries] of Object.entries(data.calendarEntries)) {
        for (const [key, entry] of Object.entries(entries)) {
          insertEntry(db, personId, date, { ...entry, id: entry.id ?? key });
        }
      }
    }
    if (data.calendarNotes) {
      db.prepare('DELETE FROM calendar_notes WHERE person_id = ?').run(
        personId,
      );
      for (const [date, note] of Object.entries(data.calendarNotes)) {
        saveCalendarNote(db, personId, date, note);
      }
    }
    if (data.activityCategories) {
      replaceCategories(db, personId, data.activityCategories);
    }
  })();
};
