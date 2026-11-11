/**
 * AI quick log: the model (primary parser) reads free-form workout notes,
 * looks every exercise up with `search_exercises` (fuzzy FTS5 + aliases),
 * then returns JSON. Code only validates the JSON and numbers and maps the
 * names to library ids (canonical English names); nothing is saved here —
 * the result becomes a new-workout draft the owner reviews and saves.
 */
import type {
  IQuickLogEntry,
  IQuickLogResult,
  QuickLogMatch,
} from '../../shared/quickLog.ts';
import type { IWorkoutExercise, IWorkoutSet } from '../../shared/training.ts';
import type { DB } from '../db.ts';

import { tool } from 'ai';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';

import { resolveExerciseName, searchExerciseRows } from './knowledge.ts';
import { languageName, PERSONA } from './prompts.ts';

const num = z.number().nullable();

/** What the model must return (JSON schema via structured outputs). */
export const quickLogSchema = z.object({
  date: z.string().nullable().describe('YYYY-MM-DD, null if not in the notes'),
  durationMin: num.describe('whole session length in minutes'),
  title: z.string().nullable(),
  notes: z
    .string()
    .nullable()
    .describe(
      'short note about the whole session in your own words (e.g. how it went), never a copy of the notes; null if none',
    ),
  items: z
    .array(
      z.object({
        kind: z
          .enum(['single', 'superset', 'sequence'])
          .describe(
            "single = one exercise; superset = exercises joined with '+' (alternated, each does all sets); sequence = exercises joined with '->' done in order as ONE set (combo / flow)",
          ),
        exercises: z
          .array(
            z.object({
              written: z.string().describe('the name exactly as in the notes'),
              name: z
                .string()
                .nullable()
                .describe(
                  'exact library name from search_exercises results, null if nothing fits',
                ),
            }),
          )
          .min(1)
          .max(12),
        reps: z
          .array(z.number())
          .max(30)
          .describe(
            'reps of each set in order: "8,8,8" -> [8, 8, 8]; [] if none',
          ),
        holdSeconds: z
          .array(z.number())
          .max(30)
          .describe(
            'static hold of each set in seconds: "30s,20s" -> [30, 20]; [] if none',
          ),
        durationSeconds: num.describe(
          'one timed block / skill session in seconds ("45 minutes session" -> 2700)',
        ),
        weightKg: num.describe('added load in kg'),
        restSeconds: num.describe('rest after each set, in seconds'),
        notes: z
          .string()
          .nullable()
          .describe('equipment / surface / style for this item, short'),
      }),
    )
    .max(40),
});
export type QuickLogOutput = z.infer<typeof quickLogSchema>;

/** Compact library search for the model (canonical names + aliases). */
export const quickLogTools = (db: DB) => ({
  search_exercises: tool({
    description:
      'Typo-tolerant search in the exercise library (names, aliases, muscles). Query with your best English reading of one exercise name (fix typos, expand shorthand). Returns canonical library names — use them exactly.',
    inputSchema: z.object({
      query: z.string().describe('One exercise name in English'),
    }),
    execute: async ({ query }) =>
      searchExerciseRows(db, query, undefined, 6).map((r) => ({
        name: r.name,
        aliases: JSON.parse(r.aliases) as string[],
        modality: r.modality,
        category: r.category,
        measurement: r.measurement,
      })),
  }),
});

export const QUICK_LOG_SEARCH_MESSAGE =
  'Step 1: call search_exercises once for EVERY exercise name in the notes (in parallel is fine), including each part of "+" pairs and "->" sequences. Fix typos and shorthand in the query (e.g. "pulups" -> "pull-ups", "c2b" -> "chest to bar pull-up", "hs" -> "handstand"). When a result does not fit, search again with another wording. Then reply with one line per name: written -> library name (or "none").';

export const QUICK_LOG_JSON_MESSAGE =
  'Step 2: now return the whole workout as JSON matching the schema. For every exercise give "written" exactly as in the notes and "name" exactly as one of the search_exercises results (canonical library name, never an alias) or null when none fits.';

/** System prompt of both quick-log steps. */
export const quickLogSystemPrompt = (lang: string, today: string): string =>
  [
    PERSONA,
    "Task: turn the trainer's free-form workout notes into a structured workout log. You are the parser: read typos, shorthand and abbreviations the way a coach would.",
    [
      'Notation:',
      '- A first line like "9.11.2026 2:30h" is the date (D.M.YYYY -> YYYY-MM-DD) and the session length (2:30h = 150 min, 1h = 60, 90min = 90).',
      '- Every other line is ONE item. "8,8,8" = reps [8, 8, 8] (three sets); "3x8" = [8, 8, 8]; "30s,30s" = holdSeconds [30, 30]. Count the sets exactly as written.',
      '- " - 3min" / " - 90s" after the numbers = restSeconds (180 / 90).',
      '- "A + B 6,6,6" = ONE item, kind superset, exercises [A, B], reps [6, 6, 6].',
      '- "A -> B -> C" = ONE item, kind sequence, exercises [A, B, C] in order; "1 rep" = reps [1]. Text before ":" (e.g. "transition freestyle") goes to notes.',
      '- "<skill> session ... 45 minutes" = ONE item with durationSeconds 2700 (no reps / holds); equipment / surface ("floor / paralettes") goes to notes. A skill session (handstand, planche, front lever...) uses the static hold exercise of that skill (e.g. Handstand Hold for free handstand practice).',
      '- Keep the order of the lines. Never merge two lines into one item and never invent sets, reps or exercises.',
      '- Top-level notes: at most one short sentence about the session as a whole (e.g. "long skill session"), or null. Never copy the notes there; per-item details go to the item notes.',
    ].join('\n'),
    [
      'Example (different notes):',
      'Notes: "12.3.2026 1h / ring rows 10,10,8 - 2min / pike pu + hollow hold 8,8 - 90s / planche lean session 20 min / muscle up -> dip 2 reps"',
      'Items: {kind single, exercises [{written "ring rows", name "Ring Row"}], reps [10,10,8], restSeconds 120}; {kind superset, exercises [{written "pike pu", name "Pike Push-Up"}, {written "hollow hold", name "Hollow Body Hold"}], reps [8,8], restSeconds 90}; {kind single, exercises [{written "planche lean session", name "Planche Lean"}], reps [], durationSeconds 1200}; {kind sequence, exercises [{written "muscle up", name "Muscle-Up"}, {written "dip", name "Dip"}], reps [2]}.',
    ].join('\n'),
    'This is a calisthenics trainer: when a name is ambiguous prefer the bodyweight / bar exercise (calisthenics) over gym machines or dumbbells, e.g. "pullover" on a bar = Bar Pullover. Negative / eccentric versions are separate library exercises when they exist; otherwise use the base exercise and write "negative" in notes.',
    `Today is ${today}. Write the title and notes in ${languageName(lang)} (short), exercise names in English.`,
  ].join('\n\n');

const MAX_REPS = 1000;
const MAX_SECONDS = 24 * 3600;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Valid YYYY-MM-DD (real calendar day) or null. */
const validDate = (value: string | null): string | null => {
  const m = value ? DATE_RE.exec(value.trim()) : null;
  if (!m) {
    return null;
  }
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));

  return d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3]
    ? m[0]
    : null;
};

/** Non-negative finite number within `max` (rounded for ints), else null. */
const clampNum = (
  value: number | null,
  max: number,
  int: boolean,
): number | null => {
  if (value === null || !Number.isFinite(value) || value < 0 || value > max) {
    return null;
  }

  return int ? Math.round(value) : value;
};

const emptySet = (): IWorkoutSet => ({
  isWarmup: false,
  reps: null,
  holdSeconds: null,
  weightKg: null,
  distanceM: null,
  durationSeconds: null,
  assistance: 'none',
  assistanceNote: '',
  rpe: null,
  rir: null,
  restSeconds: null,
  notes: '',
});

interface Resolved {
  exerciseId: string | null;
  name: string | null;
  match: QuickLogMatch;
  candidates: { id: string; name: string }[];
}

/**
 * The model's library name must be a real name / alias (canonical name back);
 * otherwise the written name is looked up (typo-tolerant) and only a close
 * match is used — anything else stays unmatched for the owner to pick.
 */
const resolveEntry = (
  db: DB,
  written: string,
  modelName: string | null,
): Resolved => {
  const candidates = searchExerciseRows(db, modelName || written, undefined, 6)
    .concat(modelName ? searchExerciseRows(db, written, undefined, 3) : [])
    .filter((r, i, all) => all.findIndex((x) => x.id === r.id) === i)
    .slice(0, 6)
    .map((r) => ({ id: r.id, name: r.name }));
  const exact = modelName ? resolveExerciseName(db, modelName, 1) : null;
  // The written name is itself a library name / alias: that one is meant
  const literal = resolveExerciseName(db, written, 1);
  if (literal && literal.match !== 'search') {
    return {
      exerciseId: literal.id,
      name: literal.name,
      match: literal.match,
      candidates,
    };
  }
  if (exact && exact.match !== 'search') {
    return {
      exerciseId: exact.id,
      name: exact.name,
      match: exact.match,
      candidates,
    };
  }
  const guess = resolveExerciseName(db, written, 0.85);
  if (guess) {
    return {
      exerciseId: guess.id,
      name: guess.name,
      match: guess.match,
      candidates,
    };
  }

  return { exerciseId: null, name: null, match: null, candidates };
};

/** Validated model output -> workout draft + review entries. */
export const buildQuickLog = (
  db: DB,
  output: QuickLogOutput,
  today: string,
): Omit<IQuickLogResult, 'sourceId'> => {
  const warnings: string[] = [];
  const date = validDate(output.date);
  if (output.date && !date) {
    warnings.push(`Invalid date "${output.date}" — using today.`);
  }
  const exercises: IWorkoutExercise[] = [];
  const entries: IQuickLogEntry[] = [];

  output.items.forEach((item, itemIndex) => {
    const rest = clampNum(item.restSeconds, MAX_SECONDS, true);
    const weight = clampNum(item.weightKg, 1000, false);
    const reps = item.reps.map((r) => clampNum(r, MAX_REPS, true));
    const holds = item.holdSeconds.map((h) => clampNum(h, MAX_SECONDS, false));
    const duration = clampNum(item.durationSeconds, MAX_SECONDS, true);
    if ([...reps, ...holds].some((v) => v === null)) {
      warnings.push(`Item ${itemIndex + 1}: dropped invalid numbers.`);
    }
    const set = (patch: Partial<IWorkoutSet>): IWorkoutSet => ({
      ...emptySet(),
      weightKg: weight,
      restSeconds: rest,
      ...patch,
    });
    const count = Math.max(reps.length, holds.length);
    const finalSets: IWorkoutSet[] =
      count > 0
        ? Array.from({ length: count }, (_, i) =>
            set({ reps: reps[i] ?? null, holdSeconds: holds[i] ?? null }),
          )
        : [set({ durationSeconds: duration })];
    const notes = (item.notes ?? '').trim().slice(0, 1000);
    const resolved = item.exercises.map((e) => ({
      written: e.written.trim().slice(0, 200),
      ...resolveEntry(db, e.written, e.name?.trim() || null),
    }));

    if (item.kind === 'sequence' && resolved.length > 1) {
      const index = exercises.length;
      exercises.push({
        id: randomUUID(),
        exerciseId: resolved[0].exerciseId ?? '',
        planExerciseId: null,
        variant: null,
        notes,
        groupId: null,
        sequence: resolved.map((r) => r.exerciseId ?? ''),
        sets: finalSets,
      });
      resolved.forEach((r, position) =>
        entries.push({ exerciseIndex: index, position, ...r }),
      );

      return;
    }
    const groupId =
      item.kind === 'superset' && resolved.length > 1 ? randomUUID() : null;
    for (const r of resolved) {
      entries.push({ exerciseIndex: exercises.length, position: 0, ...r });
      exercises.push({
        id: randomUUID(),
        exerciseId: r.exerciseId ?? '',
        planExerciseId: null,
        variant: null,
        notes,
        groupId,
        sequence: [],
        sets: finalSets.map((s) => ({ ...s })),
      });
    }
  });

  const duration = clampNum(output.durationMin, 1440, true);

  return {
    workout: {
      date: date ?? today,
      title: (output.title ?? '').trim().slice(0, 120),
      categoryId: null,
      calendarEntryId: null,
      planDayId: null,
      durationMin: duration,
      rpe: null,
      // Only the model's short note; the pasted notes live in workout_sources
      notes: (output.notes ?? '').trim().slice(0, 1000),
      exercises: exercises.slice(0, 60),
    },
    entries: entries.filter((e) => e.exerciseIndex < 60),
    warnings,
  };
};
