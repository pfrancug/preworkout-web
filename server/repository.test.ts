import type { IOpenedDatabase } from './db.ts';

import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from 'vitest';

import { openDatabase } from './db.ts';
import {
  createCalendarEntry,
  createPerson,
  deleteDiaryEntry,
  getCalendarEntries,
  getCalendarNotes,
  getCategories,
  getDiary,
  getMessages,
  getPerson,
  getPreferences,
  getSettings,
  listPeople,
  personExists,
  personOwnedBy,
  replaceCategories,
  replaceDiary,
  replaceMessages,
  saveCalendarNote,
  savePreferences,
  saveSettings,
  updateCalendarEntry,
  upsertDiaryEntries,
  upsertDiaryEntry,
} from './repository.ts';

let opened: IOpenedDatabase | null = null;
let fixtureDir: string | null = null;
let templateDir: string | null = null;
let templatePath: string | null = null;
let originalDbUrl: string | undefined;

/**
 * Migrating a fresh file per test is slow (every migration fsyncs), so the
 * suite migrates one template database up front and copies it per test;
 * openDatabase then finds no pending migrations.
 */
const removeDir = async (dir: string): Promise<void> => {
  // Windows keeps the just-closed database file locked for a moment;
  // retry briefly, then leave the temp dir to the OS sweeper.
  for (let attempt = 0; attempt < 20; attempt++) {
    try {
      rmSync(dir, { force: true, recursive: true });

      return;
    } catch {
      await new Promise((resolve) => {
        setTimeout(resolve, 50);
      });
    }
  }
};

const useDbFile = (path: string): void => {
  process.env.DATABASE_URL = `file:${path}`;
  delete process.env.DATABASE_EMBEDDED_REPLICA;
};

beforeAll(async () => {
  originalDbUrl = process.env.DATABASE_URL;
  templateDir = mkdtempSync(join(tmpdir(), 'preworkout-repository-template-'));
  templatePath = join(templateDir, 'template.db');
  useDbFile(templatePath);
  const template = await openDatabase();
  template.client.close();
}, 60_000);

afterAll(async () => {
  if (originalDbUrl === undefined) {
    delete process.env.DATABASE_URL;
  } else {
    process.env.DATABASE_URL = originalDbUrl;
  }
  if (templateDir) {
    await removeDir(templateDir);
    templateDir = null;
    templatePath = null;
  }
});

beforeEach(async () => {
  opened = null;
  fixtureDir = mkdtempSync(join(tmpdir(), 'preworkout-repository-'));
  const path = join(fixtureDir, 'test.db');
  copyFileSync(templatePath!, path);
  useDbFile(path);
  const result = await openDatabase();
  opened = result;
  await result.client.execute({
    sql: 'INSERT INTO users (id) VALUES (?)',
    args: ['user-1'],
  });
});

afterEach(async () => {
  opened?.client.close();
  opened = null;
  if (fixtureDir) {
    const dir = fixtureDir;
    fixtureDir = null;
    await removeDir(dir);
  }
});

describe('repository (direct async libsql client)', () => {
  test('people round-trip: create, list, owned-by, settings', async () => {
    const { client } = opened!;

    const person = await createPerson(client, 'user-1', {
      name: ' Piotr ',
      lastName: 'K',
      birthDate: '1990-01-15',
      height: '180',
      sex: 'male',
      activity: 1.4,
      weight: '80',
    });

    expect(person.name).toBe('Piotr');
    expect(person.birthDate).toBe('1990-01-15');
    expect(await personExists(client, person.id)).toBe(true);
    expect(await personExists(client, 'missing')).toBe(false);
    expect(await personOwnedBy(client, person.id, 'user-1')).toBe(true);
    expect(await personOwnedBy(client, person.id, 'other-user')).toBe(false);
    expect((await listPeople(client, 'user-1')).map((p) => p.id)).toContain(
      person.id,
    );
    expect(await getPerson(client, 'missing')).toBeNull();

    const settings = await getSettings(client, person.id);
    expect(settings?.name).toBe('Piotr');
    expect(settings?.activity).toBe(1.4);

    await saveSettings(client, person.id, {
      ...settings!,
      name: 'Piotr2',
      weight: '81',
    });
    expect((await getSettings(client, person.id))?.weight).toBe('81');
  });

  test('preferences upsert round-trip', async () => {
    const { client } = opened!;

    expect(await getPreferences(client, 'user-1')).toBeNull();

    await savePreferences(client, 'user-1', {
      sidebarOpen: true,
      chatPanelOpen: false,
      language: 'pl',
      defaultCalendarView: 'month',
      aiProvider: 'local',
    });
    expect(await getPreferences(client, 'user-1')).toEqual({
      sidebarOpen: true,
      chatPanelOpen: false,
      language: 'pl',
      defaultCalendarView: 'month',
      aiProvider: 'local',
    });

    await savePreferences(client, 'user-1', {
      sidebarOpen: true,
      chatPanelOpen: false,
      language: 'en',
      defaultCalendarView: 'month',
      aiProvider: 'local',
    });
    expect((await getPreferences(client, 'user-1'))?.language).toBe('en');
    expect((await getPreferences(client, 'user-1'))?.sidebarOpen).toBe(true);
  });

  test('exercise collections persist per person and survive saves without the field', async () => {
    const { client } = opened!;

    const first = await createPerson(client, 'user-1', {
      name: 'A',
      exerciseCollections: ['calisthenics'],
    });
    const second = await createPerson(client, 'user-1', { name: 'B' });

    expect(first.exerciseCollections).toEqual(['calisthenics']);
    expect((await getSettings(client, first.id))?.exerciseCollections).toEqual([
      'calisthenics',
    ]);
    expect(
      (await getSettings(client, second.id))?.exerciseCollections,
    ).toBeUndefined();

    const settings = (await getSettings(client, first.id))!;
    await saveSettings(client, first.id, {
      ...settings,
      exerciseCollections: ['free-exercise-db', 'custom'],
    });
    expect((await getSettings(client, first.id))?.exerciseCollections).toEqual([
      'free-exercise-db',
      'custom',
    ]);

    // An older payload without the field must not clear the stored selection.
    const withoutCollections = (await getSettings(client, first.id))!;
    delete withoutCollections.exerciseCollections;
    await saveSettings(client, first.id, withoutCollections);
    expect((await getSettings(client, first.id))?.exerciseCollections).toEqual([
      'free-exercise-db',
      'custom',
    ]);
  });

  test('diary upsert merges by date, batch and delete honor changes', async () => {
    const { client } = opened!;
    const person = await createPerson(client, 'user-1', { name: 'A' });

    const first = await upsertDiaryEntry(client, person.id, {
      date: '2026-01-02',
      weight: 80,
      kcal: 2000,
    });
    expect(first.id).toBe(1);
    expect(first.weight).toBe(80);

    const merged = await upsertDiaryEntry(client, person.id, {
      date: '2026-01-02T10:00:00',
      protein: 100,
    });
    expect(merged.id).toBe(1);
    expect(merged.kcal).toBe(2000);
    expect(merged.protein).toBe(100);

    const batch = await upsertDiaryEntries(client, person.id, [
      { date: '2026-01-03', weight: 79 },
      { date: '2026-01-03', protein: 90 },
    ]);
    expect(batch).toHaveLength(2);
    expect(batch[1]?.protein).toBe(90);

    const diary = await getDiary(client, person.id);
    expect(diary.map((r) => r.date)).toEqual(['2026-01-02', '2026-01-03']);
    expect(diary[1]?.weight).toBe(79);

    expect(await deleteDiaryEntry(client, person.id, 1)).toBe(true);
    expect(await deleteDiaryEntry(client, person.id, 1)).toBe(false);
    expect((await getDiary(client, person.id)).map((r) => r.date)).toEqual([
      '2026-01-03',
    ]);
  });

  test('replaceDiary inherits source/healthWeight from previous rows', async () => {
    const { client } = opened!;
    const person = await createPerson(client, 'user-1', { name: 'A' });

    const seeded = await upsertDiaryEntry(client, person.id, {
      date: '2026-01-02',
      weight: 81,
      source: 'health',
      healthWeight: 81.5,
      kcal: 2000,
      protein: 100,
    });
    expect(seeded).toMatchObject({
      id: 1,
      date: '2026-01-02',
      source: 'health',
      healthWeight: 81.5,
    });

    // Incoming rows omit source/healthWeight: the previous rows read inside
    // the write transaction (before the DELETE) must supply them.
    await replaceDiary(client, person.id, [
      {
        id: seeded.id,
        date: '2026-01-02',
        weight: 82,
        kcal: 2100,
        protein: null,
        fat: null,
        carbs: null,
      },
      {
        id: 2,
        date: '2026-01-03',
        weight: 79,
        kcal: null,
        protein: 90,
        fat: null,
        carbs: null,
      },
    ]);

    expect(await getDiary(client, person.id)).toEqual([
      {
        id: 1,
        date: '2026-01-02',
        weight: 82,
        source: 'health',
        healthWeight: 81.5,
        kcal: 2100,
        protein: null,
        fat: null,
        carbs: null,
        completed: false,
      },
      {
        id: 2,
        date: '2026-01-03',
        weight: 79,
        source: 'app',
        healthWeight: null,
        kcal: null,
        protein: 90,
        fat: null,
        carbs: null,
        completed: false,
      },
    ]);

    // Previous row matched by date when the incoming id is new.
    await replaceDiary(client, person.id, [
      {
        id: 99,
        date: '2026-01-02',
        weight: 83,
        kcal: null,
        protein: null,
        fat: null,
        carbs: null,
      },
    ]);

    expect(await getDiary(client, person.id)).toEqual([
      {
        id: 99,
        date: '2026-01-02',
        weight: 83,
        source: 'health',
        healthWeight: 81.5,
        kcal: null,
        protein: null,
        fat: null,
        carbs: null,
        completed: false,
      },
    ]);
  });

  test('categories start uninitialized, then replace round-trips', async () => {
    const { client } = opened!;
    const person = await createPerson(client, 'user-1', { name: 'A' });

    expect(await getCategories(client, person.id)).toBeNull();

    await replaceCategories(client, person.id, [
      { id: 'run', icon: 'run', name: 'Run', color: '#f00' },
      { id: 'old', icon: 'x', name: 'Old', color: '#000', archived: true },
    ]);

    expect(await getCategories(client, person.id)).toEqual([
      { id: 'run', icon: 'run', name: 'Run', color: '#f00' },
      { id: 'old', icon: 'x', name: 'Old', color: '#000', archived: true },
    ]);
  });

  test('calendar entries and notes round-trip', async () => {
    const { client } = opened!;
    const person = await createPerson(client, 'user-1', { name: 'A' });

    const entry = await createCalendarEntry(client, person.id, '2026-02-01', {
      type: 'activity',
      time: '10:00',
      name: 'Run',
    });
    expect(
      await updateCalendarEntry(client, person.id, entry.id, {
        note: 'easy',
      }),
    ).toBe(true);
    expect(
      await updateCalendarEntry(client, person.id, 'missing', { note: 'x' }),
    ).toBe(false);

    const entries = await getCalendarEntries(client, person.id);
    expect(entries['2026-02-01']?.[entry.id]?.note).toBe('easy');

    await saveCalendarNote(client, person.id, '2026-02-01', 'hello');
    expect(await getCalendarNotes(client, person.id)).toEqual({
      '2026-02-01': 'hello',
    });

    await saveCalendarNote(client, person.id, '2026-02-01', '  ');
    expect(await getCalendarNotes(client, person.id)).toEqual({});
  });

  test('chat messages replace round-trip', async () => {
    const { client } = opened!;
    const person = await createPerson(client, 'user-1', { name: 'A' });

    await replaceMessages(client, person.id, [
      { role: 'user', parts: [{ text: 'hi' }] },
    ]);
    expect(await getMessages(client, person.id)).toEqual([
      { role: 'user', parts: [{ text: 'hi' }] },
    ]);

    await replaceMessages(client, person.id, []);
    expect(await getMessages(client, person.id)).toEqual([]);
  });
});
