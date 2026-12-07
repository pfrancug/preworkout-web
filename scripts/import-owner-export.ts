/**
 * Selective import of the old Firebase owner export into the Turso database.
 *
 * Reads `<export-dir>/owner/users.json` (the owner's `users/{uid}` node) and
 * replaces the chosen parts of one person's data (default: the owner) in a
 * single transaction. Dry run by default; nothing is written without --confirm.
 *
 * Usage:
 *   npx tsx scripts/import-owner-export.ts [parts] [options]
 *
 * Parts (at least one, or --all):
 *   --profile    settings (name, age, height, sex, avatar)  -> people row
 *   --diary      data[]                                     -> diary_entries
 *   --calendar   calendarEntries + activityCategories.items -> calendar_entries, activity_categories
 *   --notes      calendarNotes                              -> calendar_notes
 *   --all        all of the above
 *
 * Options:
 *   --dir <path>     export directory (default: newest private-export/* folder)
 *   --person <id>    target person id (default: owner)
 *   --confirm        actually write (otherwise only print what would happen)
 *
 * Never imported: messages, preferences, limits, sharingPreferences, trainer*, trainingSessions.
 * Writes to the Turso database configured by DATABASE_URL / DATABASE_TOKEN in
 * .env (the same primary as local dev and production); migrations run first.
 */
import type {
  IActivityCategory,
  IAllUserData,
  ICalendarEntries,
  ICalendarEntry,
  ICalendarNotes,
  IRowData,
  IUserSettings,
} from '../shared/types.ts';

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { openDatabase } from '../server/db.ts';
import { loadEnv, projectRoot } from '../server/env.ts';
import { getCategories, importPersonData } from '../server/repository.ts';
import { queryOne } from '../server/sql.ts';

type Part = 'profile' | 'diary' | 'calendar' | 'notes';
const ALL_PARTS: Part[] = ['profile', 'diary', 'calendar', 'notes'];

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const option = (name: string): string | undefined => {
  const i = args.indexOf(`--${name}`);

  return i >= 0 ? args[i + 1] : undefined;
};

const fail = (message: string): never => {
  console.error(`Error: ${message}`);
  process.exit(1);
};

const parts = flag('all') ? ALL_PARTS : ALL_PARTS.filter((p) => flag(p));
if (parts.length === 0) {
  fail(
    'choose at least one part: --profile --diary --calendar --notes (or --all)',
  );
}

const personId = option('person') ?? 'owner';
const confirm = flag('confirm');

const findExportDir = (): string => {
  const explicit = option('dir');
  if (explicit) {
    return resolve(projectRoot, explicit);
  }
  const base = resolve(projectRoot, 'private-export');
  if (!existsSync(base)) {
    return fail('private-export/ not found; pass --dir <path>');
  }
  const dirs = readdirSync(base, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();
  if (dirs.length === 0) {
    return fail('no export folders in private-export/');
  }

  return resolve(base, dirs[dirs.length - 1]);
};

const exportDir = findExportDir();
const usersPath = resolve(exportDir, 'owner', 'users.json');
if (!existsSync(usersPath)) {
  fail(`${usersPath} not found`);
}

type Raw = Record<string, unknown>;
const isObject = (v: unknown): v is Raw =>
  !!v && typeof v === 'object' && !Array.isArray(v);

/** `users.json` is the owner node itself; tolerate a `{ uid: node }` wrapper too. */
const loadOwnerNode = (): Raw => {
  const raw = JSON.parse(readFileSync(usersPath, 'utf-8')) as unknown;
  if (!isObject(raw)) {
    return fail('users.json is not an object');
  }
  const known = ['settings', 'data', 'calendarEntries', 'calendarNotes'];
  if (known.some((k) => k in raw)) {
    return raw;
  }
  const values = Object.values(raw).filter(isObject);
  if (values.length === 1) {
    return values[0];
  }

  return fail('cannot find the owner node in users.json');
};

const node = loadOwnerNode();
const skipped: string[] = [];
const toList = (v: unknown): unknown[] =>
  Array.isArray(v) ? v : isObject(v) ? Object.values(v) : [];
const numOrNull = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? v : null;
const strOrUndef = (v: unknown): string | undefined =>
  typeof v === 'string' && v !== '' ? v : undefined;

// Profile
const parseProfile = (): IUserSettings | null => {
  const s = node.settings;
  if (!isObject(s)) {
    skipped.push('profile: no settings in export');

    return null;
  }
  const sex = s.sex === 'male' || s.sex === 'female' ? s.sex : '';

  const activity =
    typeof s.activity === 'number' && Number.isFinite(s.activity)
      ? s.activity
      : null;

  return {
    name: typeof s.name === 'string' ? s.name : '',
    lastName: typeof s.lastName === 'string' ? s.lastName : '',
    age: s.age != null ? String(s.age) : '',
    birthDate: null,
    height: s.height != null ? String(s.height) : '',
    sex,
    activity,
    weight: s.weight != null && s.weight !== '' ? String(s.weight) : '',
    ...(strOrUndef(s.avatarUrl) ? { avatarUrl: s.avatarUrl as string } : {}),
  };
};

// Diary
const parseDiary = (): IRowData[] => {
  const rows: IRowData[] = [];
  const seenIds = new Set<number>();
  toList(node.data).forEach((r, i) => {
    if (!isObject(r)) {
      skipped.push(`diary[${i}]: not an object`);

      return;
    }
    const date = typeof r.date === 'string' ? r.date.split('T')[0] : '';
    if (typeof r.id !== 'number' || !DATE_RE.test(date)) {
      skipped.push(`diary[${i}]: missing id or invalid date`);

      return;
    }
    if (seenIds.has(r.id)) {
      skipped.push(`diary[${i}]: duplicate id ${r.id}`);

      return;
    }
    seenIds.add(r.id);
    rows.push({
      id: r.id,
      date,
      weight: numOrNull(r.weight),
      kcal: numOrNull(r.kcal),
      protein: numOrNull(r.protein),
      fat: numOrNull(r.fat),
      carbs: numOrNull(r.carbs),
      completed: r.completed === true,
    });
  });

  return rows;
};

// Activity categories
const parseCategories = (): IActivityCategory[] => {
  const ac = node.activityCategories;
  const items = isObject(ac) ? toList(ac.items) : toList(ac);

  return items.flatMap((c, i) => {
    if (
      !isObject(c) ||
      typeof c.id !== 'string' ||
      typeof c.name !== 'string' ||
      typeof c.icon !== 'string' ||
      typeof c.color !== 'string'
    ) {
      skipped.push(`activityCategories[${i}]: missing id/name/icon/color`);

      return [];
    }

    return [
      {
        id: c.id,
        name: c.name,
        icon: c.icon,
        color: c.color,
        ...(c.archived === true ? { archived: true } : {}),
      },
    ];
  });
};

// Calendar entries
const parseEntries = (categoryIds: Set<string>): ICalendarEntries => {
  const result: ICalendarEntries = {};
  const ce = isObject(node.calendarEntries) ? node.calendarEntries : {};
  for (const [date, entries] of Object.entries(ce)) {
    if (!DATE_RE.test(date) || !isObject(entries)) {
      skipped.push(`calendarEntries.${date}: invalid date key`);
      continue;
    }
    for (const [key, e] of Object.entries(entries)) {
      if (!isObject(e) || (e.type !== 'activity' && e.type !== 'custom')) {
        skipped.push(`calendarEntries.${date}.${key}: invalid type`);
        continue;
      }
      if (e.type === 'activity') {
        if (typeof e.activityId !== 'string') {
          skipped.push(`calendarEntries.${date}.${key}: no activityId`);
          continue;
        }
        if (!categoryIds.has(e.activityId)) {
          skipped.push(
            `calendarEntries.${date}.${key}: unknown activityId ${e.activityId}`,
          );
          continue;
        }
      }
      const entry: ICalendarEntry = {
        id: typeof e.id === 'string' && e.id ? e.id : key,
        type: e.type,
        time: typeof e.time === 'string' ? e.time : null,
        ...(typeof e.activityId === 'string'
          ? { activityId: e.activityId }
          : {}),
        ...(strOrUndef(e.name) ? { name: e.name as string } : {}),
        ...(strOrUndef(e.icon) ? { icon: e.icon as string } : {}),
        ...(strOrUndef(e.color) ? { color: e.color as string } : {}),
        ...(typeof e.timeEnd === 'string' ? { timeEnd: e.timeEnd } : {}),
        ...(strOrUndef(e.note) ? { note: e.note as string } : {}),
      };
      (result[date] ??= {})[entry.id] = entry;
    }
  }

  return result;
};

// Calendar notes
const parseNotes = (): ICalendarNotes => {
  const cn = isObject(node.calendarNotes) ? node.calendarNotes : {};
  const notes: ICalendarNotes = {};
  for (const [date, note] of Object.entries(cn)) {
    if (!DATE_RE.test(date) || typeof note !== 'string' || !note.trim()) {
      skipped.push(`calendarNotes.${date}: invalid date or empty note`);
      continue;
    }
    notes[date] = note;
  }

  return notes;
};

loadEnv();

const payload: Partial<IAllUserData> = {};
const summary: string[] = [];

if (parts.includes('profile')) {
  const profile = parseProfile();
  if (profile) {
    payload.settings = profile;
    summary.push(
      `profile: name=${profile.name || '-'}, age=${profile.age || '-'}, height=${profile.height || '-'}, sex=${profile.sex || '-'}, avatar=${profile.avatarUrl ? `${profile.avatarUrl.length} chars` : 'none'}`,
    );
  }
}
if (parts.includes('diary')) {
  payload.data = parseDiary();
  summary.push(`diary: ${payload.data.length} rows`);
}
if (parts.includes('notes')) {
  payload.calendarNotes = parseNotes();
  summary.push(`notes: ${Object.keys(payload.calendarNotes).length}`);
}

console.log(`Export:  ${usersPath}`);
console.log(`DB:      Turso (DATABASE_URL from .env)`);
console.log(`Person:  ${personId}`);
console.log(
  `Mode:    ${confirm ? 'WRITE' : 'dry run (add --confirm to write)'}`,
);

if (!confirm) {
  if (parts.includes('calendar')) {
    const categories = parseCategories();
    const entries = parseEntries(new Set(categories.map((c) => c.id)));
    const count = Object.values(entries).reduce(
      (n, e) => n + Object.keys(e).length,
      0,
    );
    summary.push(
      `calendar: ${count} entries on ${Object.keys(entries).length} days, ${categories.length} categories (${categories.map((c) => c.name).join(', ')})`,
    );
  }
  summary.forEach((line) => console.log(`  would replace ${line}`));
  skipped.forEach((line) => console.log(`  skip ${line}`));
  process.exit(0);
}

const { client, applied } = await openDatabase();
if (applied.length > 0) {
  console.log(`Applied migrations: ${applied.join(', ')}`);
}
if (
  !(await queryOne(client, 'SELECT 1 FROM people WHERE id = ?', [personId]))
) {
  fail(`person "${personId}" does not exist`);
}

if (parts.includes('calendar')) {
  const categories = parseCategories();
  payload.activityCategories = categories;
  const entries = parseEntries(new Set(categories.map((c) => c.id)));
  payload.calendarEntries = entries;
  const count = Object.values(entries).reduce(
    (n, e) => n + Object.keys(e).length,
    0,
  );
  summary.push(
    `calendar: ${count} entries on ${Object.keys(entries).length} days, ${categories.length} categories (${categories.map((c) => c.name).join(', ')})`,
  );
}

// One transaction; each chosen part replaces that person's existing rows
await importPersonData(client, personId, payload);

summary.forEach((line) => console.log(`  replaced ${line}`));
skipped.forEach((line) => console.log(`  skipped ${line}`));
if (parts.includes('calendar')) {
  console.log(
    `  categories initialized: ${(await getCategories(client, personId)) !== null}`,
  );
}
client.close();
