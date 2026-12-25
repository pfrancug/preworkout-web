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
  deleteCalendarEntry,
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
  resolveSyncConflict,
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
        contentHash: expect.any(String),
        updatedAt: expect.any(String),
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
        contentHash: expect.any(String),
        updatedAt: expect.any(String),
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
        contentHash: expect.any(String),
        updatedAt: expect.any(String),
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

  test('sync foundations: migration 030 columns exist on audited tables', async () => {
    const { client } = opened!;
    const columnsOf = async (table: string): Promise<string[]> => {
      const result = await client.execute(`PRAGMA table_info(${table})`);

      return result.rows.map((r) => String(r.name));
    };

    expect(await columnsOf('diary_entries')).toEqual(
      expect.arrayContaining([
        'updated_at',
        'deleted_at',
        'client_uuid',
        'content_hash',
        'sync_conflict_at',
      ]),
    );
    expect(await columnsOf('calendar_entries')).toEqual(
      expect.arrayContaining([
        'updated_at',
        'deleted_at',
        'client_uuid',
        'content_hash',
        'sync_conflict_at',
      ]),
    );
    expect(await columnsOf('calendar_notes')).toEqual(
      expect.arrayContaining(['updated_at', 'deleted_at']),
    );
    expect(await columnsOf('nutrition_goals')).toEqual(
      expect.arrayContaining(['updated_at', 'deleted_at']),
    );
    expect(await columnsOf('nutrition_goal_history')).toEqual(
      expect.arrayContaining(['updated_at', 'deleted_at']),
    );
    expect(await columnsOf('exercises')).toEqual(
      expect.arrayContaining(['updated_at', 'deleted_at']),
    );
  });

  test('diary sync: identical resubmission (uuid+hash) is a no-op', async () => {
    const { client } = opened!;
    const person = await createPerson(client, 'user-1', { name: 'A' });
    const payload = {
      clientUuid: 'diary-uuid-1',
      date: '2026-03-01',
      weight: 80,
      kcal: 2000,
    };

    const first = await upsertDiaryEntry(client, person.id, payload);
    expect(first.clientUuid).toBe('diary-uuid-1');
    expect(first.contentHash).toEqual(expect.any(String));
    expect(first.updatedAt).toEqual(expect.any(String));

    const again = await upsertDiaryEntry(client, person.id, payload);
    expect(again.id).toBe(first.id);
    expect(again.updatedAt).toBe(first.updatedAt);
    expect(await getDiary(client, person.id)).toHaveLength(1);
  });

  test('diary sync: divergent content for one date keeps both rows flagged', async () => {
    const { client } = opened!;
    const person = await createPerson(client, 'user-1', { name: 'A' });

    const first = await upsertDiaryEntry(client, person.id, {
      clientUuid: 'diary-uuid-a',
      date: '2026-03-02',
      weight: 80,
      kcal: 2000,
    });
    // Same date from another device (new client UUID), different content.
    const second = await upsertDiaryEntry(client, person.id, {
      clientUuid: 'diary-uuid-b',
      date: '2026-03-02',
      weight: 81,
      kcal: 2100,
    });

    expect(second.id).not.toBe(first.id);
    const rows = await getDiary(client, person.id);
    expect(rows).toHaveLength(2);
    expect(rows.map((r) => r.kcal).sort()).toEqual([2000, 2100]);
    for (const row of rows) {
      expect(row.syncConflictAt).toEqual(expect.any(String));
    }
    expect(rows[0]?.syncConflictAt).toBe(rows[1]?.syncConflictAt);

    // Same UUID, different content: also kept as a second flagged row.
    const third = await upsertDiaryEntry(client, person.id, {
      clientUuid: 'diary-uuid-a',
      date: '2026-03-02',
      weight: 82,
      kcal: 2200,
    });
    expect(third.id).not.toBe(first.id);
    expect(third.syncConflictAt).toEqual(expect.any(String));
    expect(await getDiary(client, person.id)).toHaveLength(3);

    // Identical content under a new UUID for the same date deduplicates.
    const dupe = await upsertDiaryEntry(client, person.id, {
      clientUuid: 'diary-uuid-c',
      date: '2026-03-02',
      weight: 80,
      kcal: 2000,
    });
    expect(dupe.id).toBe(first.id);
    expect(await getDiary(client, person.id)).toHaveLength(3);
  });

  test('diary sync: non-overlapping fields for one date merge, either order', async () => {
    const { client } = opened!;
    const person = await createPerson(client, 'user-1', { name: 'A' });
    const weight = (date: string) => ({
      clientUuid: `w-${date}`,
      date,
      weight: 80,
      source: 'app' as const,
    });
    // Shipped iOS builds always send all four macros, null when empty.
    const nutrition = (date: string) => ({
      clientUuid: `n-${date}`,
      date,
      kcal: 2000,
      protein: 150,
      fat: null,
      carbs: null,
    });

    for (const [date, first, second] of [
      ['2026-05-01', weight, nutrition],
      ['2026-05-02', nutrition, weight],
    ] as const) {
      const a = await upsertDiaryEntry(client, person.id, first(date));
      const b = await upsertDiaryEntry(client, person.id, second(date));
      expect(b).toMatchObject({
        id: a.id,
        weight: 80,
        source: 'app',
        kcal: 2000,
        protein: 150,
      });
      expect(b.syncConflictAt).toBeUndefined();

      // Outbox replays of both bodies change nothing.
      for (const body of [first(date), second(date)]) {
        const replay = await upsertDiaryEntry(client, person.id, body);
        expect(replay.id).toBe(a.id);
        expect(replay.updatedAt).toBe(b.updatedAt);
      }
    }
    expect(await getDiary(client, person.id)).toHaveLength(2);
  });

  test('diary sync: same client UUID adds fields, but a changed or cleared one conflicts', async () => {
    const { client } = opened!;
    const person = await createPerson(client, 'user-1', { name: 'A' });
    const base = { clientUuid: 'u-1', date: '2026-05-03' };
    const first = await upsertDiaryEntry(client, person.id, {
      ...base,
      weight: 80,
    });
    const added = await upsertDiaryEntry(client, person.id, {
      ...base,
      kcal: 2000,
    });
    expect(added).toMatchObject({ id: first.id, weight: 80, kcal: 2000 });
    expect(added.syncConflictAt).toBeUndefined();

    const cleared = await upsertDiaryEntry(client, person.id, {
      ...base,
      kcal: null,
    });
    expect(cleared.id).not.toBe(first.id);
    expect(cleared.syncConflictAt).toEqual(expect.any(String));
  });

  test('diary sync: app weight joins a Health weight; a partly divergent patch conflicts', async () => {
    const { client } = opened!;
    const person = await createPerson(client, 'user-1', { name: 'A' });
    const health = await upsertDiaryEntry(client, person.id, {
      date: '2026-05-04',
      weight: 79.5,
      healthWeight: 79.5,
      source: 'health',
    });
    const app = await upsertDiaryEntry(client, person.id, {
      clientUuid: 'u-2',
      date: '2026-05-04',
      weight: 80,
      source: 'app',
    });
    expect(app).toMatchObject({
      id: health.id,
      weight: 80,
      healthWeight: 79.5,
      source: 'app',
    });
    expect(app.syncConflictAt).toBeUndefined();

    // New kcal, but a different weight: real divergence, nothing overwritten.
    const divergent = await upsertDiaryEntry(client, person.id, {
      clientUuid: 'u-3',
      date: '2026-05-04',
      weight: 82,
      kcal: 1800,
    });
    expect(divergent.id).not.toBe(app.id);
    const rows = await getDiary(client, person.id);
    expect(rows.map((r) => r.weight)).toEqual([80, 82]);
    expect(rows.every((r) => r.syncConflictAt)).toBe(true);
  });

  test('diary soft delete: hidden by default, visible when requested', async () => {
    const { client } = opened!;
    const person = await createPerson(client, 'user-1', { name: 'A' });
    const saved = await upsertDiaryEntry(client, person.id, {
      date: '2026-03-03',
      weight: 79,
    });

    expect(await deleteDiaryEntry(client, person.id, saved.id)).toBe(true);
    expect(await deleteDiaryEntry(client, person.id, saved.id)).toBe(false);
    expect(await getDiary(client, person.id)).toEqual([]);

    const withDeleted = await getDiary(client, person.id, {
      includeDeleted: true,
    });
    expect(withDeleted).toHaveLength(1);
    expect(withDeleted[0]?.deletedAt).toEqual(expect.any(String));
  });

  test('calendar sync: identical resubmission dedupes, divergent keeps both', async () => {
    const { client } = opened!;
    const person = await createPerson(client, 'user-1', { name: 'A' });
    const payload = {
      id: 'entry-uuid-1',
      type: 'activity' as const,
      time: '10:00',
      name: 'Run',
    };

    const first = await createCalendarEntry(
      client,
      person.id,
      '2026-04-01',
      payload,
    );
    expect(first.id).toBe('entry-uuid-1');
    expect(first.updatedAt).toEqual(expect.any(String));

    const again = await createCalendarEntry(
      client,
      person.id,
      '2026-04-01',
      payload,
    );
    expect(again.id).toBe(first.id);
    expect(again.updatedAt).toBe(first.updatedAt);

    const divergent = await createCalendarEntry(
      client,
      person.id,
      '2026-04-01',
      {
        ...payload,
        name: 'Ride',
      },
    );
    expect(divergent.id).not.toBe(first.id);
    expect(divergent.clientUuid).toBe('entry-uuid-1');
    expect(divergent.syncConflictAt).toEqual(expect.any(String));

    const entries = await getCalendarEntries(client, person.id);
    const day = Object.values(entries['2026-04-01'] ?? {});
    expect(day).toHaveLength(2);
    expect(day.find((e) => e.id === first.id)?.syncConflictAt).toBe(
      divergent.syncConflictAt,
    );
  });

  test('sync conflict resolution: diary both ways, replay no-op, cross-person rejected', async () => {
    const { client } = opened!;
    const person = await createPerson(client, 'user-1', { name: 'A' });
    const other = await createPerson(client, 'user-1', { name: 'B' });

    const seedPair = async (date: string) => {
      const first = await upsertDiaryEntry(client, person.id, {
        clientUuid: `resolve-${date}-a`,
        date,
        weight: 80,
        kcal: 2000,
      });
      const second = await upsertDiaryEntry(client, person.id, {
        clientUuid: `resolve-${date}-b`,
        date,
        weight: 81,
        kcal: 2100,
      });

      return { first, second };
    };

    // Keep the first record; the loser becomes a tombstone.
    const pairA = await seedPair('2026-03-10');
    const keptA = await resolveSyncConflict(client, person.id, {
      table: 'diary',
      keepId: pairA.first.id,
      dropId: pairA.second.id,
    });
    expect(keptA.outcome).toBe('resolved');
    const keptARecord = keptA.outcome === 'resolved' ? keptA.record : undefined;
    expect(keptARecord?.id).toBe(pairA.first.id);
    expect(keptARecord?.syncConflictAt).toBeUndefined();
    expect((await getDiary(client, person.id)).map((r) => r.id)).toContain(
      pairA.first.id,
    );

    // Replay: same kept record, no writes (updated_at stable), loser stays gone.
    const replay = await resolveSyncConflict(client, person.id, {
      table: 'diary',
      keepId: pairA.first.id,
      dropId: pairA.second.id,
    });
    expect(replay.outcome).toBe('resolved');
    const replayRecord =
      replay.outcome === 'resolved' ? replay.record : undefined;
    expect(replayRecord?.id).toBe(pairA.first.id);
    expect(replayRecord?.updatedAt).toBe(keptARecord?.updatedAt);
    const withDeleted = await getDiary(client, person.id, {
      includeDeleted: true,
    });
    const loserA = withDeleted.find((r) => r.id === pairA.second.id);
    expect(loserA?.deletedAt).toEqual(expect.any(String));
    expect(loserA?.syncConflictAt).toEqual(expect.any(String));

    // Keep the second record of a fresh pair.
    const pairB = await seedPair('2026-03-11');
    const keptB = await resolveSyncConflict(client, person.id, {
      table: 'diary',
      keepId: pairB.second.id,
      dropId: pairB.first.id,
    });
    expect(keptB.outcome).toBe('resolved');
    expect(keptB.outcome === 'resolved' ? keptB.record.id : undefined).toBe(
      pairB.second.id,
    );

    // Cross-person: the pair does not exist under the other person.
    const pairC = await seedPair('2026-03-12');
    const cross = await resolveSyncConflict(client, other.id, {
      table: 'diary',
      keepId: pairC.first.id,
      dropId: pairC.second.id,
    });
    expect(cross.outcome).toBe('not_found');
    const pairCRows = (await getDiary(client, person.id)).filter(
      (r) => r.date === '2026-03-12',
    );
    expect(pairCRows).toHaveLength(2);

    // Mismatched pair: unrelated dates without markers are rejected.
    const lone = await upsertDiaryEntry(client, person.id, {
      date: '2026-03-13',
      weight: 70,
    });
    const mismatched = await resolveSyncConflict(client, person.id, {
      table: 'diary',
      keepId: pairC.first.id,
      dropId: lone.id,
    });
    expect(mismatched.outcome).toBe('invalid');
  });

  test('sync conflict resolution: calendar pair resolves and loser is a tombstone', async () => {
    const { client } = opened!;
    const person = await createPerson(client, 'user-1', { name: 'A' });

    const first = await createCalendarEntry(client, person.id, '2026-04-10', {
      id: 'resolve-cal-1',
      type: 'custom',
      time: null,
      name: 'One',
    });
    const second = await createCalendarEntry(client, person.id, '2026-04-10', {
      id: 'resolve-cal-1',
      type: 'custom',
      time: null,
      name: 'Two',
    });

    const kept = await resolveSyncConflict(client, person.id, {
      table: 'calendar',
      keepId: second.id,
      dropId: first.id,
    });
    expect(kept.outcome).toBe('resolved');
    const keptRecord = kept.outcome === 'resolved' ? kept.record : undefined;
    expect(keptRecord?.id).toBe(second.id);
    expect(keptRecord?.syncConflictAt).toBeUndefined();

    const visible = await getCalendarEntries(client, person.id);
    expect(Object.keys(visible['2026-04-10'] ?? {})).toEqual([second.id]);
    const withDeleted = await getCalendarEntries(
      client,
      person.id,
      null,
      null,
      {
        includeDeleted: true,
      },
    );
    expect(withDeleted['2026-04-10']?.[first.id]?.deletedAt).toEqual(
      expect.any(String),
    );

    // Replay keeps the same record and does not resurrect the loser.
    const replay = await resolveSyncConflict(client, person.id, {
      table: 'calendar',
      keepId: second.id,
      dropId: first.id,
    });
    expect(replay.outcome).toBe('resolved');
    expect(
      (await getCalendarEntries(client, person.id))['2026-04-10']?.[first.id],
    ).toBeUndefined();
  });

  test('calendar soft delete and note tombstone round-trip', async () => {
    const { client } = opened!;
    const person = await createPerson(client, 'user-1', { name: 'A' });
    const entry = await createCalendarEntry(client, person.id, '2026-04-02', {
      type: 'custom',
      time: null,
      name: 'Dentist',
    });

    await deleteCalendarEntry(client, person.id, entry.id);
    expect(await getCalendarEntries(client, person.id)).toEqual({});
    const withDeleted = await getCalendarEntries(
      client,
      person.id,
      null,
      null,
      { includeDeleted: true },
    );
    expect(withDeleted['2026-04-02']?.[entry.id]?.deletedAt).toEqual(
      expect.any(String),
    );

    await saveCalendarNote(client, person.id, '2026-04-02', 'hello');
    await saveCalendarNote(client, person.id, '2026-04-02', ' ');
    expect(await getCalendarNotes(client, person.id)).toEqual({});
    expect(
      await getCalendarNotes(client, person.id, null, null, {
        includeDeleted: true,
      }),
    ).toEqual({ '2026-04-02': 'hello' });

    // Saving again resurrects the tombstone.
    await saveCalendarNote(client, person.id, '2026-04-02', 'back');
    expect(await getCalendarNotes(client, person.id)).toEqual({
      '2026-04-02': 'back',
    });

    // Re-creating a soft-deleted entry under the same client UUID resurrects
    // its tombstone instead of colliding with the PK.
    const recreated = await createCalendarEntry(
      client,
      person.id,
      '2026-04-02',
      {
        id: entry.id,
        type: 'custom',
        time: null,
        name: 'Dentist',
      },
    );
    expect(recreated.id).toBe(entry.id);
    expect(recreated.deletedAt).toBeUndefined();
    expect(
      (await getCalendarEntries(client, person.id))['2026-04-02']?.[entry.id]
        ?.name,
    ).toBe('Dentist');
  });

  test('calendar patch bumps updated_at only on real change', async () => {
    const { client } = opened!;
    const person = await createPerson(client, 'user-1', { name: 'A' });
    const entry = await createCalendarEntry(client, person.id, '2026-04-03', {
      type: 'custom',
      time: '09:00',
      name: 'Yoga',
    });
    const before = (await getCalendarEntries(client, person.id))[
      '2026-04-03'
    ]?.[entry.id];
    expect(before?.updatedAt).toEqual(expect.any(String));

    expect(
      await updateCalendarEntry(client, person.id, entry.id, { note: 'mat' }),
    ).toBe(true);
    const after = (await getCalendarEntries(client, person.id))['2026-04-03']?.[
      entry.id
    ];
    expect(after?.note).toBe('mat');
    expect(after?.contentHash).not.toBe(before?.contentHash);

    expect(
      await updateCalendarEntry(client, person.id, entry.id, { note: 'mat' }),
    ).toBe(true);
    const repeated = (await getCalendarEntries(client, person.id))[
      '2026-04-03'
    ]?.[entry.id];
    expect(repeated?.updatedAt).toBe(after?.updatedAt);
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
