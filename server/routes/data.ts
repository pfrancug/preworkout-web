import type {
  IActivityCategory,
  ICalendarEntry,
  IChatMessage,
  IRowData,
  IUserPreferences,
  IUserSettings,
} from '../../shared/types.ts';
import type { DB } from '../db.ts';
import type { z } from 'zod';

import { Hono } from 'hono';

import {
  calendarDateRangeQuerySchema,
  calendarEntryCreateSchema,
  calendarEntryPatchSchema,
  calendarNoteSchema,
  createPersonInputSchema,
  diaryEntriesBatchSchema,
  diaryPatchSchema,
  jsonArraySchema,
  updatePersonInputSchema,
  userPreferencesSchema,
  userSettingsSchema,
} from '../../shared/data.ts';
import {
  categoriesStamp,
  diaryStamp,
  jsonWithEtag,
  peopleStamp,
  personStamp,
  preferencesStamp,
} from '../http/etag.ts';
import * as repo from '../repository.ts';
import {
  isTransientDbError,
  retryIfBusy,
  TRANSIENT_DB_MESSAGE,
} from '../sqliteErrors.ts';
import { getUser } from '../users.ts';
import { registerAiRoutes } from './ai.ts';
import { registerAnalyticsRoutes } from './analytics.ts';
import { registerDraftRoutes } from './drafts.ts';
import { registerHealthRoutes } from './health.ts';
import { registerProposalRoutes } from './proposals.ts';
import { registerQuickLogRoutes } from './quickLog.ts';
import { registerReportRoutes } from './reports.ts';
import { registerTrainingRoutes } from './training.ts';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const errorMessageOf = (error: z.ZodError): string =>
  error.issues[0]?.message ?? 'Invalid request';

/** Request JSON body, or null (the schemas below turn that into a 400). */
const jsonBody = async (c: { req: { json: () => Promise<unknown> } }) =>
  c.req.json().catch(() => null);

/**
 * REST CRUD for the app data, all scoped to one person of the signed-in
 * account: `/api/people/:personId/...` (404 for another account's person).
 */
export const createDataRoutes = (
  db: DB,
  options: { syncNow?: () => void } = {},
) => {
  const app = new Hono();

  app.get('/preferences', (c) => {
    const userId = c.get('userId');

    return jsonWithEtag(c, preferencesStamp(db, userId), () =>
      repo.getPreferences(db, userId),
    );
  });

  app.put('/preferences', async (c) => {
    const parsed = userPreferencesSchema.safeParse(await jsonBody(c));
    if (!parsed.success) {
      return c.json({ error: 'Invalid preferences' }, 400);
    }
    repo.savePreferences(
      db,
      c.get('userId'),
      parsed.data as unknown as IUserPreferences,
    );

    return c.body(null, 204);
  });

  // People management
  app.get('/people', (c) => {
    const userId = c.get('userId');
    let people = repo.listPeople(db, userId);
    if (people.length === 0) {
      // A brand-new account's profile may not have reached this replica yet.
      try {
        options.syncNow?.();
      } catch (err) {
        console.error('people sync failed', err);
      }
      people = repo.listPeople(db, userId);
    }
    if (people.length === 0 && getUser(db, userId)) {
      repo.ensureOwnerPerson(db, userId, getUser(db, userId)?.name ?? '');
      people = repo.listPeople(db, userId);
    }

    return jsonWithEtag(c, peopleStamp(db, userId), people);
  });
  app.post('/people', async (c) => {
    const parsed = createPersonInputSchema.safeParse(await jsonBody(c));
    if (!parsed.success) {
      return c.json({ error: errorMessageOf(parsed.error) }, 400);
    }

    return c.json(repo.createPerson(db, c.get('userId'), parsed.data), 201);
  });

  const person = new Hono<{ Variables: { personId: string } }>();

  person.use('*', async (c, next) => {
    const personId = c.req.param('personId');
    if (!personId || !repo.personOwnedBy(db, personId, c.get('userId'))) {
      return c.json({ error: 'Person not found' }, 404);
    }
    c.set('personId', personId);
    await next();
  });

  person.get('/', (c) => {
    const personId = c.get('personId');

    return jsonWithEtag(c, personStamp(db, personId), () =>
      repo.getPerson(db, personId),
    );
  });
  person.patch('/', async (c) => {
    const parsed = updatePersonInputSchema.safeParse(await jsonBody(c));
    if (!parsed.success) {
      return c.json({ error: errorMessageOf(parsed.error) }, 400);
    }

    return c.json(repo.updatePerson(db, c.get('personId'), parsed.data));
  });
  person.delete('/', (c) => {
    if (repo.getPerson(db, c.get('personId'))?.isOwner) {
      return c.json({ error: 'The owner cannot be deleted' }, 403);
    }
    repo.deletePerson(db, c.get('personId'));

    return c.body(null, 204);
  });

  // Settings (profile)
  person.get('/settings', (c) => {
    const personId = c.get('personId');

    return jsonWithEtag(c, personStamp(db, personId), () =>
      repo.getSettings(db, personId),
    );
  });
  person.put('/settings', async (c) => {
    const parsed = userSettingsSchema.safeParse(await jsonBody(c));
    if (!parsed.success) {
      return c.json({ error: errorMessageOf(parsed.error) }, 400);
    }
    repo.saveSettings(
      db,
      c.get('personId'),
      parsed.data as unknown as IUserSettings,
    );

    return c.body(null, 204);
  });

  // Diary
  person.get('/diary', (c) => {
    const personId = c.get('personId');

    return jsonWithEtag(c, diaryStamp(db, personId), () =>
      repo.getDiary(db, personId),
    );
  });
  person.put('/diary', async (c) => {
    const parsed = jsonArraySchema.safeParse(await jsonBody(c));
    if (!parsed.success) {
      return c.json({ error: 'Expected an array of rows' }, 400);
    }
    repo.replaceDiary(
      db,
      c.get('personId'),
      parsed.data as unknown as IRowData[],
    );

    return c.body(null, 204);
  });
  person.put('/diary/entries/batch', async (c) => {
    const parsed = diaryEntriesBatchSchema.safeParse(await jsonBody(c));
    if (!parsed.success) {
      return c.json({ error: 'Expected an array of entries' }, 400);
    }
    const rawEntries = Array.isArray(parsed.data)
      ? parsed.data
      : parsed.data.entries;
    if (!Array.isArray(rawEntries) || rawEntries.length === 0) {
      return c.json({ error: 'Expected an array of entries' }, 400);
    }
    if (rawEntries.length > 1000) {
      return c.json({ error: 'Too many entries' }, 400);
    }
    const entries: repo.IDiaryPatch[] = [];
    for (const raw of rawEntries) {
      const entry = diaryPatchSchema.safeParse(raw);
      if (!entry.success) {
        return c.json({ error: errorMessageOf(entry.error) }, 400);
      }
      entry.data.date = entry.data.date.split('T')[0];
      entries.push(entry.data as unknown as repo.IDiaryPatch);
    }

    try {
      const rows = await retryIfBusy(() =>
        repo.upsertDiaryEntries(db, c.get('personId'), entries),
      );

      return c.json(rows);
    } catch (error) {
      if (isTransientDbError(error)) {
        c.header('Retry-After', '1');

        return c.json({ error: TRANSIENT_DB_MESSAGE }, 503);
      }
      throw error;
    }
  });
  person.put('/diary/entries', async (c) => {
    const parsed = diaryPatchSchema.safeParse(await jsonBody(c));
    if (!parsed.success) {
      return c.json({ error: errorMessageOf(parsed.error) }, 400);
    }
    const input = parsed.data as unknown as repo.IDiaryPatch;
    input.date = input.date.split('T')[0];

    return c.json(repo.upsertDiaryEntry(db, c.get('personId'), input));
  });
  person.delete('/diary/entries/:entryId', (c) => {
    const id = Number(c.req.param('entryId'));
    if (!Number.isInteger(id) || id < 1) {
      return c.json({ error: 'Invalid id' }, 400);
    }
    if (!repo.deleteDiaryEntry(db, c.get('personId'), id)) {
      return c.json({ error: 'Not found' }, 404);
    }

    return c.body(null, 204);
  });

  // Activity categories
  person.get('/categories', (c) => {
    const personId = c.get('personId');

    return jsonWithEtag(c, categoriesStamp(db, personId), () =>
      repo.getCategories(db, personId),
    );
  });
  person.put('/categories', async (c) => {
    const parsed = jsonArraySchema.safeParse(await jsonBody(c));
    if (!parsed.success) {
      return c.json({ error: 'Expected an array of categories' }, 400);
    }
    repo.replaceCategories(
      db,
      c.get('personId'),
      parsed.data as unknown as IActivityCategory[],
    );

    return c.body(null, 204);
  });

  // Calendar entries
  person.get('/calendar/entries', (c) => {
    const parsed = calendarDateRangeQuerySchema.safeParse({
      from: c.req.query('from'),
      to: c.req.query('to'),
    });
    if (!parsed.success) {
      return c.json({ error: errorMessageOf(parsed.error) }, 400);
    }

    return c.json(
      repo.getCalendarEntries(
        db,
        c.get('personId'),
        parsed.data.from ?? null,
        parsed.data.to ?? null,
      ),
    );
  });
  person.post('/calendar/entries', async (c) => {
    const parsed = calendarEntryCreateSchema.safeParse(await jsonBody(c));
    if (!parsed.success) {
      return c.json({ error: errorMessageOf(parsed.error) }, 400);
    }

    return c.json(
      repo.createCalendarEntry(
        db,
        c.get('personId'),
        parsed.data.date,
        parsed.data.entry as unknown as Omit<ICalendarEntry, 'id'>,
      ),
      201,
    );
  });
  person.patch('/calendar/entries/:entryId', async (c) => {
    const parsed = calendarEntryPatchSchema.safeParse(await jsonBody(c));
    if (!parsed.success) {
      return c.json({ error: errorMessageOf(parsed.error) }, 400);
    }
    const ok = repo.updateCalendarEntry(
      db,
      c.get('personId'),
      c.req.param('entryId'),
      parsed.data as unknown as {
        note?: string;
        time?: string | null;
        timeEnd?: string | null;
      },
    );

    return ok ? c.body(null, 204) : c.json({ error: 'Entry not found' }, 404);
  });
  person.delete('/calendar/entries/:entryId', (c) => {
    repo.deleteCalendarEntry(db, c.get('personId'), c.req.param('entryId'));

    return c.body(null, 204);
  });

  // Calendar notes
  person.get('/calendar/notes', (c) => {
    const parsed = calendarDateRangeQuerySchema.safeParse({
      from: c.req.query('from'),
      to: c.req.query('to'),
    });
    if (!parsed.success) {
      return c.json({ error: errorMessageOf(parsed.error) }, 400);
    }

    return c.json(
      repo.getCalendarNotes(
        db,
        c.get('personId'),
        parsed.data.from ?? null,
        parsed.data.to ?? null,
      ),
    );
  });
  person.put('/calendar/notes/:date', async (c) => {
    const date = c.req.param('date');
    const parsed = calendarNoteSchema.safeParse(await jsonBody(c));
    if (!DATE_RE.test(date) || !parsed.success) {
      return c.json({ error: 'Invalid note' }, 400);
    }
    repo.saveCalendarNote(db, c.get('personId'), date, parsed.data.note);

    return c.body(null, 204);
  });

  // AI chat history
  person.get('/messages', (c) =>
    c.json(repo.getMessages(db, c.get('personId'))),
  );
  person.put('/messages', async (c) => {
    const parsed = jsonArraySchema.safeParse(await jsonBody(c));
    if (!parsed.success) {
      return c.json({ error: 'Expected an array of messages' }, 400);
    }
    repo.replaceMessages(
      db,
      c.get('personId'),
      parsed.data as unknown as IChatMessage[],
    );

    return c.body(null, 204);
  });
  person.delete('/messages', (c) => {
    repo.replaceMessages(db, c.get('personId'), []);

    return c.body(null, 204);
  });

  // Training plans + workout logs
  registerTrainingRoutes(person, db);
  registerAnalyticsRoutes(person, db);
  registerAiRoutes(person, db);
  registerReportRoutes(person, db);
  registerProposalRoutes(person, db);
  registerQuickLogRoutes(person, db);
  registerDraftRoutes(person, db);
  registerHealthRoutes(person, db);

  app.route('/people/:personId', person);

  return app;
};
