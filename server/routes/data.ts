import type {
  IActivityCategory,
  ICalendarEntry,
  IChatMessage,
  IPersonInput,
  IRowData,
  IUserPreferences,
  IUserSettings,
} from '../../shared/types.ts';
import type { DB } from '../db.ts';

import { Hono } from 'hono';

import { birthDateError } from '../../shared/age.ts';
import { inRange, LIMITS, parseDecimalText } from '../../shared/limits.ts';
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

/** Error message for an invalid `birthDate` (undefined / null / '' clear it), else null. */
const validateBirthDate = (birthDate: unknown): string | null => {
  if (birthDate === undefined || birthDate === null || birthDate === '') {
    return null;
  }

  return birthDateError(birthDate);
};
const SEXES = ['', 'male', 'female'];

/** Returns an error message, or null when the person input is valid. */
const validatePersonInput = (
  input: IPersonInput,
  requireName: boolean,
): string | null => {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return 'Invalid person';
  }
  if (requireName && !input.name?.trim()) {
    return 'Name is required';
  }
  if (input.name !== undefined && !input.name.trim()) {
    return 'Name cannot be empty';
  }
  for (const field of [
    'name',
    'lastName',
    'age',
    'height',
    'sex',
    'weight',
  ] as const) {
    if (input[field] !== undefined && typeof input[field] !== 'string') {
      return `Invalid ${field}`;
    }
  }
  if (input.sex !== undefined && !SEXES.includes(input.sex)) {
    return 'Invalid sex';
  }
  const birthDateIssue = validateBirthDate(input.birthDate);
  if (birthDateIssue) {
    return birthDateIssue;
  }
  const textIssue = validatePersonNumbers(input);
  if (textIssue) {
    return textIssue;
  }
  if (
    input.activity !== undefined &&
    input.activity !== null &&
    (typeof input.activity !== 'number' ||
      Number.isNaN(input.activity) ||
      input.activity < 1 ||
      input.activity > 3)
  ) {
    return 'Invalid activity';
  }

  return null;
};

/** Numbers kept as text on a person (empty = not set) must be sane. */
const validatePersonNumbers = (input: IPersonInput): string | null => {
  for (const field of ['name', 'lastName'] as const) {
    if ((input[field]?.length ?? 0) > 200) {
      return `${field} is too long`;
    }
  }
  const age = input.age?.trim();
  if (age) {
    const value = Number(age);
    if (
      !Number.isInteger(value) ||
      !inRange(value, LIMITS.ageYears.min, LIMITS.ageYears.max)
    ) {
      return `Age must be between ${LIMITS.ageYears.min} and ${LIMITS.ageYears.max}`;
    }
  }
  const height = input.height?.trim();
  if (height) {
    const value = parseDecimalText(height);
    if (
      value === null ||
      !inRange(value, LIMITS.heightCm.min, LIMITS.heightCm.max)
    ) {
      return `Height must be between ${LIMITS.heightCm.min} and ${LIMITS.heightCm.max} cm`;
    }
  }
  const weight = input.weight?.trim();
  if (weight) {
    const value = parseDecimalText(weight);
    if (
      value === null ||
      !inRange(value, LIMITS.bodyWeightKg.min, LIMITS.bodyWeightKg.max)
    ) {
      return `Weight must be between ${LIMITS.bodyWeightKg.min} and ${LIMITS.bodyWeightKg.max} kg`;
    }
  }

  return null;
};

const isOptionalNumber = (value: unknown): boolean =>
  value === undefined ||
  value === null ||
  (typeof value === 'number' && Number.isFinite(value));

/** null / undefined / 0 (cleared) or a plausible body weight. */
const isBodyWeightOrNull = (value: unknown): boolean =>
  value === undefined ||
  value === null ||
  value === 0 ||
  inRange(value, LIMITS.bodyWeightKg.min, LIMITS.bodyWeightKg.max);

/** null / undefined or a number in [0, max]. */
const isCapped = (value: unknown, max: number): boolean =>
  value === undefined || value === null || inRange(value, 0, max);

/** Returns an error message, or null when the diary patch is valid. */
const validateDiaryPatch = (input: repo.IDiaryPatch): string | null => {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return 'Invalid entry';
  }
  const date = input.date?.split('T')[0];
  if (!DATE_RE.test(date ?? '')) {
    return 'Invalid date';
  }
  if (
    input.id !== undefined &&
    input.id !== null &&
    (typeof input.id !== 'number' ||
      !Number.isInteger(input.id) ||
      input.id < 0)
  ) {
    return 'Invalid id';
  }
  for (const field of ['weight', 'kcal', 'protein', 'fat', 'carbs'] as const) {
    if (!isOptionalNumber(input[field])) {
      return `Invalid ${field}`;
    }
  }
  if (!isBodyWeightOrNull(input.weight)) {
    return `Weight must be between ${LIMITS.bodyWeightKg.min} and ${LIMITS.bodyWeightKg.max} kg`;
  }
  if (!isCapped(input.kcal, LIMITS.diaryKcal.max)) {
    return `kcal must be between 0 and ${LIMITS.diaryKcal.max}`;
  }
  for (const field of ['protein', 'fat', 'carbs'] as const) {
    if (!isCapped(input[field], LIMITS.diaryMacroGrams.max)) {
      return `${field} must be between 0 and ${LIMITS.diaryMacroGrams.max}`;
    }
  }
  if (input.completed !== undefined && typeof input.completed !== 'boolean') {
    return 'Invalid completed';
  }
  if (
    input.source !== undefined &&
    input.source !== 'app' &&
    input.source !== 'health'
  ) {
    return 'Invalid source';
  }
  if (!isOptionalNumber(input.healthWeight)) {
    return 'Invalid healthWeight';
  }
  if (!isBodyWeightOrNull(input.healthWeight)) {
    return `healthWeight must be between ${LIMITS.bodyWeightKg.min} and ${LIMITS.bodyWeightKg.max} kg`;
  }

  return null;
};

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
    const prefs = await c.req.json<IUserPreferences>();
    if (!prefs || typeof prefs !== 'object' || Array.isArray(prefs)) {
      return c.json({ error: 'Invalid preferences' }, 400);
    }
    repo.savePreferences(db, c.get('userId'), prefs);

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
    const input = await c.req.json<IPersonInput>();
    const error = validatePersonInput(input, true);
    if (error) {
      return c.json({ error }, 400);
    }

    return c.json(repo.createPerson(db, c.get('userId'), input), 201);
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
    const input = await c.req.json<IPersonInput>();
    const error = validatePersonInput(input, false);
    if (error) {
      return c.json({ error }, 400);
    }

    return c.json(repo.updatePerson(db, c.get('personId'), input));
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
    const settings = await c.req.json<IUserSettings>();
    const birthDateIssue = validateBirthDate(settings?.birthDate);
    if (birthDateIssue) {
      return c.json({ error: birthDateIssue }, 400);
    }
    repo.saveSettings(db, c.get('personId'), settings);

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
    const rows = await c.req.json<IRowData[]>();
    if (!Array.isArray(rows)) {
      return c.json({ error: 'Expected an array of rows' }, 400);
    }
    repo.replaceDiary(db, c.get('personId'), rows);

    return c.body(null, 204);
  });
  person.put('/diary/entries/batch', async (c) => {
    const body = await c.req.json<
      { entries?: repo.IDiaryPatch[] } | repo.IDiaryPatch[]
    >();
    const entries = Array.isArray(body) ? body : body?.entries;
    if (!Array.isArray(entries) || entries.length === 0) {
      return c.json({ error: 'Expected an array of entries' }, 400);
    }
    if (entries.length > 1000) {
      return c.json({ error: 'Too many entries' }, 400);
    }
    for (const input of entries) {
      const error = validateDiaryPatch(input);
      if (error) {
        return c.json({ error }, 400);
      }
      input.date = input.date.split('T')[0];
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
    const input = await c.req.json<repo.IDiaryPatch>();
    const error = validateDiaryPatch(input);
    if (error) {
      return c.json({ error }, 400);
    }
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
    const categories = await c.req.json<IActivityCategory[]>();
    if (!Array.isArray(categories)) {
      return c.json({ error: 'Expected an array of categories' }, 400);
    }
    repo.replaceCategories(db, c.get('personId'), categories);

    return c.body(null, 204);
  });

  // Calendar entries
  person.get('/calendar/entries', (c) =>
    c.json(repo.getCalendarEntries(db, c.get('personId'))),
  );
  person.post('/calendar/entries', async (c) => {
    const { date, entry } = await c.req.json<{
      date: string;
      entry: Omit<ICalendarEntry, 'id'>;
    }>();
    if (!DATE_RE.test(date ?? '') || !entry) {
      return c.json({ error: 'Invalid entry' }, 400);
    }
    if (entry.type !== 'activity' && entry.type !== 'custom') {
      return c.json({ error: 'Invalid entry type' }, 400);
    }

    return c.json(
      repo.createCalendarEntry(db, c.get('personId'), date, entry),
      201,
    );
  });
  person.patch('/calendar/entries/:entryId', async (c) => {
    const patch = await c.req.json<{
      note?: string;
      time?: string | null;
      timeEnd?: string | null;
    }>();
    const ok = repo.updateCalendarEntry(
      db,
      c.get('personId'),
      c.req.param('entryId'),
      patch,
    );

    return ok ? c.body(null, 204) : c.json({ error: 'Entry not found' }, 404);
  });
  person.delete('/calendar/entries/:entryId', (c) => {
    repo.deleteCalendarEntry(db, c.get('personId'), c.req.param('entryId'));

    return c.body(null, 204);
  });

  // Calendar notes
  person.get('/calendar/notes', (c) =>
    c.json(repo.getCalendarNotes(db, c.get('personId'))),
  );
  person.put('/calendar/notes/:date', async (c) => {
    const date = c.req.param('date');
    const { note } = await c.req.json<{ note: string }>();
    if (!DATE_RE.test(date) || typeof note !== 'string') {
      return c.json({ error: 'Invalid note' }, 400);
    }
    repo.saveCalendarNote(db, c.get('personId'), date, note);

    return c.body(null, 204);
  });

  // AI chat history
  person.get('/messages', (c) =>
    c.json(repo.getMessages(db, c.get('personId'))),
  );
  person.put('/messages', async (c) => {
    const messages = await c.req.json<IChatMessage[]>();
    if (!Array.isArray(messages)) {
      return c.json({ error: 'Expected an array of messages' }, 400);
    }
    repo.replaceMessages(db, c.get('personId'), messages);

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
