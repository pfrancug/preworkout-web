import type {
  IActivityCategory,
  IAllUserData,
  ICalendarEntries,
  ICalendarEntry,
  ICalendarNotes,
  IChatMessage,
} from '../shared/types.ts';
import type { Executor } from './repository-db.ts';
import type { Client } from '@libsql/client';

import { randomUUID } from 'node:crypto';

import {
  now,
  queryAll,
  queryOne,
  runSql,
  withWriteTx,
} from './repository-db.ts';
import { replaceDiaryTx } from './repository-diary.ts';
import {
  personExists,
  savePreferencesTx,
  saveSettings,
} from './repository-people.ts';
import { OWNER_USER_ID } from './users.ts';
// People/settings/preferences - implementation in ./repository-people.ts;
// re-exported here so existing callers keep importing from ./repository.ts.

export {
  createPerson,
  deletePerson,
  ensureOwnerPerson,
  getPerson,
  getPreferences,
  getSettings,
  listPeople,
  personExists,
  personOwnedBy,
  savePreferences,
  saveSettings,
  updatePerson,
} from './repository-people.ts';

// Diary - implementation in ./repository-diary.ts; re-exported here so
// existing callers keep importing from ./repository.ts.

export type { IDiaryPatch } from './repository-diary.ts';
export {
  deleteDiaryEntry,
  getDiary,
  replaceDiary,
  upsertDiaryEntries,
  upsertDiaryEntry,
} from './repository-diary.ts';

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
