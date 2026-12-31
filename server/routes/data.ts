import type {
  IActivityCategory,
  ICalendarEntry,
  IRowData,
  IUserPreferences,
  IUserSettings,
} from '../../shared/types.ts';
import type { Client } from '@libsql/client';
import type { z } from 'zod';

import { Hono } from 'hono';

import {
  calendarDateRangeQuerySchema,
  calendarEntryCreateSchema,
  calendarEntryPatchSchema,
  calendarNoteSchema,
  diaryEntriesBatchSchema,
  diaryPatchSchema,
  jsonArraySchema,
  updatePersonInputSchema,
  userPreferencesSchema,
  userSettingsSchema,
} from '../../shared/data.ts';
import { registerAiPersonRoutes } from '../ai/mountAiRoutes.ts';
import {
  categoriesStamp,
  diaryStamp,
  ifFresh,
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
import { registerAnalyticsRoutes } from './analytics.ts';
import { registerDraftRoutes } from './drafts.ts';
import { registerHealthRoutes } from './health.ts';
import { registerSyncConflictRoutes } from './syncConflicts.ts';
import { registerTrainingRoutes } from './training.ts';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const errorMessageOf = (error: z.ZodError): string =>
  error.issues[0]?.message ?? 'Invalid request';

/** Request JSON body, or null (the schemas below turn that into a 400). */
const jsonBody = async (c: { req: { json: () => Promise<unknown> } }) =>
  c.req.json().catch(() => null);

/**
 * Validates a profile body. A birth date equal to the stored one is accepted
 * even when a new one would not be (age limits), so that it cannot block
 * saving the other fields.
 */
const parseProfile = async <T extends { birthDate?: string | null }>(
  client: Client,
  personId: string,
  schema: z.ZodType<T>,
  body: unknown,
) => {
  const parsed = schema.safeParse(body);
  const birthDate = (body as { birthDate?: unknown } | null)?.birthDate;
  if (parsed.success || typeof birthDate !== 'string' || !birthDate) {
    return parsed;
  }
  if ((await repo.getPerson(client, personId))?.birthDate !== birthDate) {
    return parsed;
  }
  const rest = schema.safeParse({ ...(body as object), birthDate: undefined });
  if (rest.success) {
    rest.data.birthDate = birthDate;
  }

  return rest;
};

/**
 * REST CRUD for the app data, all scoped to one person of the signed-in
 * account: `/api/people/:personId/...` (404 for another account's person).
 */
export const createDataRoutes = (
  client: Client,
  options: { syncNow?: () => void } = {},
) => {
  const app = new Hono();

  app.get('/preferences', async (c) => {
    const userId = c.get('userId');
    const fresh = ifFresh(c, await preferencesStamp(client, userId));
    if (fresh) {
      return fresh;
    }

    return c.json(await repo.getPreferences(client, userId));
  });

  app.put('/preferences', async (c) => {
    const parsed = userPreferencesSchema.safeParse(await jsonBody(c));
    if (!parsed.success) {
      return c.json({ error: 'Invalid preferences' }, 400);
    }
    await repo.savePreferences(
      client,
      c.get('userId'),
      parsed.data as unknown as IUserPreferences,
    );

    return c.body(null, 204);
  });

  // People management
  app.get('/people', async (c) => {
    const userId = c.get('userId');
    let people = await repo.listPeople(client, userId);
    if (people.length === 0) {
      // A brand-new account's profile may not have reached this replica yet.
      try {
        options.syncNow?.();
      } catch (err) {
        console.error('people sync failed', err);
      }
      people = await repo.listPeople(client, userId);
    }
    const user = await getUser(client, userId);
    if (people.length === 0 && user) {
      await repo.ensureOwnerPerson(client, userId, user.name ?? '');
      people = await repo.listPeople(client, userId);
    }

    return jsonWithEtag(c, await peopleStamp(client, userId), people);
  });
  // An account is one person: the owner, created on the first read above.
  app.post('/people', (c) =>
    c.json({ error: 'An account can have only one person' }, 403),
  );

  const person = new Hono<{ Variables: { personId: string } }>();

  person.use('*', async (c, next) => {
    const personId = c.req.param('personId');
    if (
      !personId ||
      !(await repo.personOwnedBy(client, personId, c.get('userId')))
    ) {
      return c.json({ error: 'Person not found' }, 404);
    }
    c.set('personId', personId);
    await next();
  });

  person.get('/', async (c) => {
    const personId = c.get('personId');
    const fresh = ifFresh(c, await personStamp(client, personId));
    if (fresh) {
      return fresh;
    }

    return c.json(await repo.getPerson(client, personId));
  });
  person.patch('/', async (c) => {
    const parsed = await parseProfile(
      client,
      c.get('personId'),
      updatePersonInputSchema,
      await jsonBody(c),
    );
    if (!parsed.success) {
      return c.json({ error: errorMessageOf(parsed.error) }, 400);
    }

    return c.json(
      await repo.updatePerson(client, c.get('personId'), parsed.data),
    );
  });
  person.delete('/', async (c) => {
    if ((await repo.getPerson(client, c.get('personId')))?.isOwner) {
      return c.json({ error: 'The owner cannot be deleted' }, 403);
    }
    await repo.deletePerson(client, c.get('personId'));

    return c.body(null, 204);
  });

  // Settings (profile)
  person.get('/settings', async (c) => {
    const personId = c.get('personId');
    const fresh = ifFresh(c, await personStamp(client, personId));
    if (fresh) {
      return fresh;
    }

    return c.json(await repo.getSettings(client, personId));
  });
  person.put('/settings', async (c) => {
    const parsed = await parseProfile(
      client,
      c.get('personId'),
      userSettingsSchema,
      await jsonBody(c),
    );
    if (!parsed.success) {
      return c.json({ error: errorMessageOf(parsed.error) }, 400);
    }
    await repo.saveSettings(
      client,
      c.get('personId'),
      parsed.data as unknown as IUserSettings,
    );

    return c.body(null, 204);
  });

  // Diary
  person.get('/diary', async (c) => {
    const personId = c.get('personId');
    const includeDeleted =
      c.req.query('includeDeleted') === '1' ||
      c.req.query('includeDeleted') === 'true';
    if (!includeDeleted) {
      const fresh = ifFresh(c, await diaryStamp(client, personId));
      if (fresh) {
        return fresh;
      }
    }

    return c.json(await repo.getDiary(client, personId, { includeDeleted }));
  });
  person.put('/diary', async (c) => {
    const parsed = jsonArraySchema.safeParse(await jsonBody(c));
    if (!parsed.success) {
      return c.json({ error: 'Expected an array of rows' }, 400);
    }
    await repo.replaceDiary(
      client,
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
        repo.upsertDiaryEntries(client, c.get('personId'), entries),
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

    try {
      const row = await retryIfBusy(() =>
        repo.upsertDiaryEntry(client, c.get('personId'), input),
      );

      return c.json(row);
    } catch (error) {
      if (isTransientDbError(error)) {
        c.header('Retry-After', '1');

        return c.json({ error: TRANSIENT_DB_MESSAGE }, 503);
      }
      throw error;
    }
  });
  person.delete('/diary/entries/:entryId', async (c) => {
    const id = Number(c.req.param('entryId'));
    if (!Number.isInteger(id) || id < 1) {
      return c.json({ error: 'Invalid id' }, 400);
    }
    if (!(await repo.deleteDiaryEntry(client, c.get('personId'), id))) {
      return c.json({ error: 'Not found' }, 404);
    }

    return c.body(null, 204);
  });

  // Activity categories
  person.get('/categories', async (c) => {
    const personId = c.get('personId');
    // Before the ETag: seeding changes it, so a cached null is not reused.
    await retryIfBusy(() => repo.seedCategories(client, personId));
    const fresh = ifFresh(c, await categoriesStamp(client, personId));
    if (fresh) {
      return fresh;
    }

    return c.json(await repo.getCategories(client, personId));
  });
  person.put('/categories', async (c) => {
    const parsed = jsonArraySchema.safeParse(await jsonBody(c));
    if (!parsed.success) {
      return c.json({ error: 'Expected an array of categories' }, 400);
    }
    await repo.replaceCategories(
      client,
      c.get('personId'),
      parsed.data as unknown as IActivityCategory[],
    );

    return c.body(null, 204);
  });

  // Calendar entries
  person.get('/calendar/entries', async (c) => {
    const parsed = calendarDateRangeQuerySchema.safeParse({
      from: c.req.query('from'),
      to: c.req.query('to'),
    });
    if (!parsed.success) {
      return c.json({ error: errorMessageOf(parsed.error) }, 400);
    }

    return c.json(
      await repo.getCalendarEntries(
        client,
        c.get('personId'),
        parsed.data.from ?? null,
        parsed.data.to ?? null,
        {
          includeDeleted:
            c.req.query('includeDeleted') === '1' ||
            c.req.query('includeDeleted') === 'true',
        },
      ),
    );
  });
  person.post('/calendar/entries', async (c) => {
    const parsed = calendarEntryCreateSchema.safeParse(await jsonBody(c));
    if (!parsed.success) {
      return c.json({ error: errorMessageOf(parsed.error) }, 400);
    }

    try {
      const entry = await retryIfBusy(() =>
        repo.createCalendarEntry(
          client,
          c.get('personId'),
          parsed.data.date,
          parsed.data.entry as unknown as Omit<ICalendarEntry, 'id'> & {
            id?: string;
          },
        ),
      );

      return c.json(entry, 201);
    } catch (error) {
      if (isTransientDbError(error)) {
        c.header('Retry-After', '1');

        return c.json({ error: TRANSIENT_DB_MESSAGE }, 503);
      }
      throw error;
    }
  });
  person.patch('/calendar/entries/:entryId', async (c) => {
    const parsed = calendarEntryPatchSchema.safeParse(await jsonBody(c));
    if (!parsed.success) {
      return c.json({ error: errorMessageOf(parsed.error) }, 400);
    }
    const result = await repo.updateCalendarEntry(
      client,
      c.get('personId'),
      c.req.param('entryId'),
      parsed.data as unknown as {
        date?: string;
        note?: string;
        time?: string | null;
        timeEnd?: string | null;
      },
    );

    if (result === 'linked') {
      return c.json(
        { error: 'This activity belongs to a workout and cannot be moved' },
        400,
      );
    }

    return result
      ? c.body(null, 204)
      : c.json({ error: 'Entry not found' }, 404);
  });
  person.delete('/calendar/entries/:entryId', async (c) => {
    await repo.deleteCalendarEntry(
      client,
      c.get('personId'),
      c.req.param('entryId'),
    );

    return c.body(null, 204);
  });

  // Calendar notes
  person.get('/calendar/notes', async (c) => {
    const parsed = calendarDateRangeQuerySchema.safeParse({
      from: c.req.query('from'),
      to: c.req.query('to'),
    });
    if (!parsed.success) {
      return c.json({ error: errorMessageOf(parsed.error) }, 400);
    }

    return c.json(
      await repo.getCalendarNotes(
        client,
        c.get('personId'),
        parsed.data.from ?? null,
        parsed.data.to ?? null,
        {
          includeDeleted:
            c.req.query('includeDeleted') === '1' ||
            c.req.query('includeDeleted') === 'true',
        },
      ),
    );
  });
  person.put('/calendar/notes/:date', async (c) => {
    const date = c.req.param('date');
    const parsed = calendarNoteSchema.safeParse(await jsonBody(c));
    if (!DATE_RE.test(date) || !parsed.success) {
      return c.json({ error: 'Invalid note' }, 400);
    }
    await repo.saveCalendarNote(
      client,
      c.get('personId'),
      date,
      parsed.data.note,
    );

    return c.body(null, 204);
  });

  // Training plans + workout logs
  registerTrainingRoutes(person, client);
  registerAnalyticsRoutes(person, client);
  registerAiPersonRoutes(person, client);
  registerDraftRoutes(person, client);
  registerHealthRoutes(person, client);
  registerSyncConflictRoutes(person, client);

  app.route('/people/:personId', person);

  return app;
};
