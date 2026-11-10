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

const now = () => new Date().toISOString();

// People / settings

export const personExists = (db: DB, personId: string): boolean =>
  !!db.prepare('SELECT 1 FROM people WHERE id = ?').get(personId);

interface PersonListRow {
  id: string;
  is_owner: number;
  name: string;
  age: string;
  height: string;
  sex: IUserSettings['sex'];
  avatar_url: string | null;
  created_at: string;
}

const toPerson = (r: PersonListRow): IPerson => ({
  id: r.id,
  isOwner: r.is_owner === 1,
  name: r.name,
  age: r.age,
  height: r.height,
  sex: r.sex,
  createdAt: r.created_at,
  ...(r.avatar_url ? { avatarUrl: r.avatar_url } : {}),
});

const PERSON_COLUMNS =
  'id, is_owner, name, age, height, sex, avatar_url, created_at';

/** Owner first, then people in creation order. */
export const listPeople = (db: DB): IPerson[] =>
  (
    db
      .prepare(
        `SELECT ${PERSON_COLUMNS} FROM people ORDER BY is_owner DESC, created_at, rowid`,
      )
      .all() as PersonListRow[]
  ).map(toPerson);

export const getPerson = (db: DB, personId: string): IPerson | null => {
  const row = db
    .prepare(`SELECT ${PERSON_COLUMNS} FROM people WHERE id = ?`)
    .get(personId) as PersonListRow | undefined;

  return row ? toPerson(row) : null;
};

export const createPerson = (db: DB, input: IPersonInput): IPerson => {
  const id = randomUUID();
  db.prepare(
    'INSERT INTO people (id, name, age, height, sex) VALUES (?, ?, ?, ?, ?)',
  ).run(
    id,
    input.name?.trim() ?? '',
    input.age ?? '',
    input.height ?? '',
    input.sex ?? '',
  );

  return getPerson(db, id)!;
};

export const updatePerson = (
  db: DB,
  personId: string,
  input: IPersonInput,
): IPerson | null => {
  const sets: string[] = [];
  const values: string[] = [];
  for (const [field, value] of [
    ['name', input.name?.trim()],
    ['age', input.age],
    ['height', input.height],
    ['sex', input.sex],
  ] as const) {
    if (value !== undefined) {
      sets.push(`${field} = ?`);
      values.push(value);
    }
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
  age: string;
  height: string;
  sex: IUserSettings['sex'];
  avatar_url: string | null;
}

export const getSettings = (db: DB, personId: string): IUserSettings | null => {
  const row = db
    .prepare(
      'SELECT name, age, height, sex, avatar_url FROM people WHERE id = ?',
    )
    .get(personId) as PersonRow | undefined;

  if (!row) {
    return null;
  }

  return {
    name: row.name,
    age: row.age,
    height: row.height,
    sex: row.sex,
    ...(row.avatar_url ? { avatarUrl: row.avatar_url } : {}),
  };
};

export const saveSettings = (
  db: DB,
  personId: string,
  settings: IUserSettings,
): void => {
  db.prepare(
    `UPDATE people
     SET name = ?, age = ?, height = ?, sex = ?, avatar_url = ?, updated_at = ?
     WHERE id = ?`,
  ).run(
    settings.name ?? '',
    settings.age ?? '',
    settings.height ?? '',
    settings.sex ?? '',
    settings.avatarUrl ?? null,
    now(),
    personId,
  );
};

// App preferences (owner UI)

export const getPreferences = (db: DB): IUserPreferences | null => {
  const rows = db.prepare('SELECT key, value FROM app_preferences').all() as {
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

export const savePreferences = (db: DB, prefs: IUserPreferences): void => {
  const upsert = db.prepare(
    `INSERT INTO app_preferences (key, value) VALUES (?, ?)
     ON CONFLICT (key) DO UPDATE SET value = excluded.value`,
  );
  db.transaction(() => {
    for (const [key, value] of Object.entries(prefs)) {
      upsert.run(key, JSON.stringify(value));
    }
  })();
};

// Diary

interface DiaryRow {
  id: number;
  date: string;
  weight: number | null;
  kcal: number | null;
  protein: number | null;
  fat: number | null;
  carbs: number | null;
  completed: number;
}

export const getDiary = (db: DB, personId: string): IRowData[] =>
  (
    db
      .prepare(
        `SELECT id, date, weight, kcal, protein, fat, carbs, completed
         FROM diary_entries WHERE person_id = ? ORDER BY date, id`,
      )
      .all(personId) as DiaryRow[]
  ).map((r) => ({ ...r, completed: r.completed === 1 }));

/** Replace the whole diary of a person (the client saves the full table). */
export const replaceDiary = (
  db: DB,
  personId: string,
  rows: IRowData[],
): void => {
  const insert = db.prepare(
    `INSERT INTO diary_entries
       (person_id, id, date, weight, kcal, protein, fat, carbs, completed)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  db.transaction(() => {
    db.prepare('DELETE FROM diary_entries WHERE person_id = ?').run(personId);
    for (const r of rows) {
      insert.run(
        personId,
        r.id,
        r.date.split('T')[0],
        r.weight ?? null,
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
): ICalendarEntries => {
  const rows = db
    .prepare(
      `SELECT id, date, type, activity_id, name, icon, color, time, time_end, note
       FROM calendar_entries WHERE person_id = ? ORDER BY date, rowid`,
    )
    .all(personId) as EntryRow[];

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

export const getCalendarNotes = (db: DB, personId: string): ICalendarNotes =>
  Object.fromEntries(
    (
      db
        .prepare(
          'SELECT date, note FROM calendar_notes WHERE person_id = ? ORDER BY date',
        )
        .all(personId) as { date: string; note: string }[]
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
}

export const getMessages = (db: DB, personId: string): IChatMessage[] =>
  (
    db
      .prepare(
        `SELECT role, parts, attached_dataset FROM chat_messages
         WHERE person_id = ? ORDER BY sort_index, id`,
      )
      .all(personId) as MessageRow[]
  ).map((r) => ({
    role: r.role,
    parts: JSON.parse(r.parts) as IChatMessage['parts'],
    ...(r.attached_dataset
      ? { attachedDataset: JSON.parse(r.attached_dataset) as unknown[] }
      : {}),
  }));

/** Replace the whole chat history of a person (the client saves the full list). */
export const replaceMessages = (
  db: DB,
  personId: string,
  messages: IChatMessage[],
): void => {
  const insert = db.prepare(
    `INSERT INTO chat_messages (person_id, role, parts, attached_dataset, sort_index)
     VALUES (?, ?, ?, ?, ?)`,
  );
  db.transaction(() => {
    db.prepare('DELETE FROM chat_messages WHERE person_id = ?').run(personId);
    messages.forEach((m, i) => {
      insert.run(
        personId,
        m.role,
        JSON.stringify(m.parts ?? []),
        m.attachedDataset ? JSON.stringify(m.attachedDataset) : null,
        i,
      );
    });
  })();
};

// Export / import / delete

export const exportPersonData = (db: DB, personId: string): IAllUserData => {
  const messages = getMessages(db, personId);
  const data = getDiary(db, personId);
  const calendarEntries = getCalendarEntries(db, personId);
  const calendarNotes = getCalendarNotes(db, personId);

  return {
    settings: getSettings(db, personId),
    preferences: getPreferences(db),
    messages: messages.length ? messages : null,
    data: data.length ? data : null,
    calendarEntries: Object.keys(calendarEntries).length
      ? calendarEntries
      : null,
    calendarNotes: Object.keys(calendarNotes).length ? calendarNotes : null,
    activityCategories: getCategories(db, personId),
  };
};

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
      savePreferences(db, data.preferences);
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

/** Delete all data of a person but keep the person row (profile reset to empty). */
export const deletePersonData = (db: DB, personId: string): void => {
  db.transaction(() => {
    for (const table of [
      'diary_entries',
      'activity_categories',
      'calendar_entries',
      'calendar_notes',
      'chat_messages',
    ]) {
      db.prepare(`DELETE FROM ${table} WHERE person_id = ?`).run(personId);
    }
    db.prepare(
      `UPDATE people SET name = '', age = '', height = '', sex = '', avatar_url = NULL,
         categories_initialized = 0, updated_at = ? WHERE id = ?`,
    ).run(now(), personId);
    const person = db
      .prepare('SELECT is_owner FROM people WHERE id = ?')
      .get(personId) as { is_owner: number } | undefined;
    if (person?.is_owner === 1) {
      db.prepare('DELETE FROM app_preferences').run();
    }
  })();
};
