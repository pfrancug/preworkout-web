import type {
  IActivityCategory,
  IAllUserData,
  IChatMessage,
} from '../shared/types.ts';
import type { Executor } from './repository-db.ts';
import type { Client } from '@libsql/client';

import { DEFAULT_CATEGORIES } from '../shared/activities.ts';
import { insertEntry, saveCalendarNote } from './repository-calendar.ts';
import {
  now,
  queryAll,
  queryOne,
  runSql,
  withWriteTx,
} from './repository-db.ts';
import { replaceDiaryTx } from './repository-diary-write.ts';
import { savePreferencesTx, saveSettings } from './repository-people.ts';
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

// Diary - reads in ./repository-diary.ts, writes in
// ./repository-diary-write.ts; re-exported here so existing callers keep
// importing from ./repository.ts.

export type { IDiaryPatch } from './repository-diary.ts';
export { getDiary } from './repository-diary.ts';
export {
  deleteDiaryEntry,
  replaceDiary,
  upsertDiaryEntries,
  upsertDiaryEntry,
} from './repository-diary-write.ts';

// Calendar entries/notes - implementation in ./repository-calendar.ts;
// re-exported here so existing callers keep importing from ./repository.ts.

export {
  createCalendarEntry,
  deleteCalendarEntry,
  getCalendarEntries,
  getCalendarNotes,
  saveCalendarNote,
  updateCalendarEntry,
} from './repository-calendar.ts';

// Sync conflicts - resolution in ./repository-sync-conflicts.ts; re-exported
// here so existing callers keep importing from ./repository.ts.

export type {
  ISyncConflictResolveRequest,
  ISyncConflictResolveResult,
} from './repository-sync-conflicts.ts';
export { resolveSyncConflict } from './repository-sync-conflicts.ts';

// Activity categories

interface CategoryRow {
  id: string;
  icon: string;
  name: string;
  color: string;
  archived: number;
}

/** Returns null while categories were never saved. */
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

/**
 * Saves the default categories of a person who never had any, so reads never
 * answer null (iOS 0.2.0 fails on it) and statistics can name the activities.
 */
export const seedCategories = async (
  client: Client,
  personId: string,
): Promise<void> => {
  const isNew = async (exec: Executor) =>
    (
      await queryOne<{ categories_initialized: number }>(
        exec,
        'SELECT categories_initialized FROM people WHERE id = ?',
        [personId],
      )
    )?.categories_initialized === 0;
  if (!(await isNew(client))) {
    return;
  }
  await withWriteTx(client, async (tx) => {
    // Checked again under the write lock: another client may have saved some.
    if (await isNew(tx)) {
      await replaceCategoriesTx(tx, personId, DEFAULT_CATEGORIES);
    }
  });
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
