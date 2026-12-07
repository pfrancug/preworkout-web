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
import type {
  IWorkoutExercise,
  IWorkoutSet,
  IWorkoutSetStep,
} from '../../shared/training.ts';
import type { Executor } from '../sql.ts';

import { tool } from 'ai';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';

import { resolveExerciseName, searchExerciseRows } from './knowledge.ts';
import { languageName, PERSONA } from './prompts.ts';

const num = z.number().nullable();

/** What the model must return (JSON schema via structured outputs). */
export const quickLogSchema = z.object({
  date: z.string().nullable().describe('YYYY-MM-DD, null if not in the notes'),
  durationMin: num.describe(
    'whole session length in minutes, ONLY when the notes give it (e.g. "2:30h"); null otherwise — never guess or copy it from an example',
  ),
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
            "single = one exercise; sequence = combo: exercises done one after another with NO rest in between as ONE set ('A -> B', and 'A + B' unless it says superset); superset = only when the notes say superset / SS or the exercises alternate with their own rests (each does all its sets)",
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
              reps: z
                .array(z.number())
                .max(30)
                .nullable()
                .describe(
                  'own reps of THIS exercise inside a combo, only when it differs from the item reps: a lead-in without a number gets [1] ("pullover + straight bar dips 6,6,6" -> pullover [1]), an explicit count is used ("2 pullover + 6 dips" -> pullover [2]); null otherwise (also for the last exercise)',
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
        setNotes: z
          .array(z.string())
          .max(30)
          .describe(
            'note of each set in order, "" for none: "1 - false grip, 1 - wrist only" -> ["false grip", "wrist only"]; [] if no set has its own note',
          ),
        weightKg: num.describe(
          'added load in kg for EVERY set ("20kg", "+20kg", "20 kg", "BW+10" -> 10); null if none or given per set',
        ),
        setWeightsKg: z
          .array(z.number().nullable())
          .max(30)
          .describe(
            'added load of each set when given per set ("4@20, 3@25" -> [20, 25]); [] otherwise',
          ),
        assistance: z
          .enum(['none', 'band', 'partner', 'other'])
          .nullable()
          .describe(
            'assisted sets: "band" -> band, negative load "-20kg" -> other; null if none',
          ),
        assistanceNote: z
          .string()
          .nullable()
          .describe('assistance detail, e.g. "-20kg", "red band"'),
        restSeconds: num.describe('rest after each set, in seconds'),
        notes: z
          .string()
          .nullable()
          .describe(
            'what applies to the whole exercise: style ("slow", "deep"), equipment, surface; short. Never words that are already part of the name or the numbers ("weighted", "session", typos of the name); "" if nothing is left',
          ),
      }),
    )
    .max(40),
});
export type QuickLogOutput = z.infer<typeof quickLogSchema>;

/** Compact library search for the model (canonical names + aliases). */
export const quickLogTools = (client: Executor, userId?: string) => ({
  search_exercises: tool({
    description:
      'Typo-tolerant search in the exercise library (names, aliases, muscles). Query with your best English reading of one exercise name (fix typos, expand shorthand). Returns canonical library names — use them exactly.',
    inputSchema: z.object({
      query: z.string().describe('One exercise name in English'),
    }),
    execute: async ({ query }) =>
      (await searchExerciseRows(client, query, undefined, 6, userId)).map(
        (r) => ({
          name: r.name,
          aliases: JSON.parse(r.aliases) as string[],
          modality: r.modality,
          category: r.category,
          measurement: r.measurement,
        }),
      ),
  }),
});

export const QUICK_LOG_SEARCH_MESSAGE =
  'Step 1: call search_exercises once for EVERY exercise name in the notes (in parallel is fine), including each part of "+" pairs and "->" sequences. Fix typos and shorthand in the query (e.g. "pulups" -> "pull-ups", "c2b" -> "chest to bar pull-up", "hs" -> "handstand"). When a result does not fit, search again with another wording. Then reply with one line per name: written -> library name (or "none").';

export const quickLogJsonMessage = (lang: string) =>
  `Step 2: now return the whole workout as JSON matching the schema. For every exercise give "written" exactly as in the notes and "name" exactly as one of the search_exercises results (canonical library name, never an alias) or null when none fits. Put per-set notes in setNotes and per-set loads in setWeightsKg. Write the title in ${languageName(lang)}, not in English.`;

/** System prompt of both quick-log steps. */
export const quickLogSystemPrompt = (lang: string, today: string): string =>
  [
    PERSONA,
    "Task: turn the trainer's free-form workout notes into a structured workout log. You are the parser: read typos, shorthand and abbreviations the way a coach would.",
    [
      'Notation:',
      '- A first line like "9.11.2026 2:30h" is the date (D.M.YYYY -> YYYY-MM-DD) and the session length (2:30h = 150 min, 1h = 60, 90min = 90). A first line with only a date ("6.11.2026") means durationMin null.',
      '- Every other line is ONE item. "8,8,8" = reps [8, 8, 8] (three sets); "3x8" = [8, 8, 8]; "30s,30s" = holdSeconds [30, 30]. Count the sets exactly as written.',
      '- Rest = restSeconds: "3min" / "3 min" = 180, "3:30min" (m:ss) = 210, "90s" = 90, "2\u2019" or "2\'" = 120. A time anywhere in the line (" - 3min", ", 3:30min,") is the rest between sets, unless it is a session length ("40 minutes session").',
      '- Added load applies to EVERY set of that exercise: "weighted pullups, 20kg" / "+20kg" / "20 kg" / "BW+10" -> weightKg 20 (BW+10 -> 10), unless given per set: "4@20, 3@25" -> reps [4, 3], setWeightsKg [20, 25], weightKg null. Negative load or assistance ("-20kg", "band", "red band") -> assistance other / band with assistanceNote "-20kg" / "red band", weightKg null.',
      '- Set notes: a word or phrase right after ONE set value belongs to THAT set only: "1 - false grip, 1 - false grip, 1 - wrist only" -> reps [1, 1, 1], setNotes ["false grip", "false grip", "wrist only"] (here " - " joins a set and its note, it is not rest). Words that describe the whole exercise go to the item notes: style before the name ("slow chest to bar" -> notes "slow", "deep dips" -> exercise Dip, notes "deep"), equipment, surface.',
      '- "A + B 6,6,6" with no rest between A and B = a COMBO: ONE item, kind sequence (one continuous chain, zero rest inside; the rest is only between whole combo sets). The numbers belong to the LAST exercise (B). An exercise before "+" without its own number is a lead-in / transition done ONCE per set: its exercise reps [1]. Example: "pullover + straight bar dips 6,6,6 - 3 min" = one pullover to get on top of the bar, then straight away 6 straight bar dips, three times -> {kind sequence, exercises [{written "pullover", name "Bar Pullover", reps [1]}, {written "straight bar dips", name "Straight Bar Dip", reps null}], reps [6,6,6], restSeconds 180}. NOT two exercises with 6,6,6 each and NOT a superset. Explicit counts stay: "2 pullover + 6 dips" -> pullover reps [2], item reps [6].',
      '- Superset (kind superset, exercises alternate, each does all sets) ONLY when the notes say "superset" / "SS" or give separate rests for each: "SS: pike pu 8,8 + hollow hold 20s,20s - 90s" -> pike reps [8,8], item holdSeconds [20,20].',
      '- "A -> B -> C" = ONE item, kind sequence, exercises [A, B, C] in order; "1 rep" = reps [1]. Text before ":" (e.g. "transition freestyle") goes to notes.',
      '- "<skill> session ... 45 minutes" = ONE item with durationSeconds 2700 (no reps / holds); equipment / surface ("floor / paralettes") goes to notes. A skill session (handstand, planche, front lever...) uses the static hold exercise of that skill (e.g. Handstand Hold for free handstand practice).',
      '- Keep the order of the lines. Never merge two lines into one item and never invent sets, reps or exercises.',
      '- Top-level notes: at most one short sentence about the session as a whole (e.g. "long skill session"), or null. Never copy the notes there; per-item details go to the item notes.',
    ].join('\n'),
    [
      'Example (different notes):',
      'Notes: "12.3.2026 1h / ring rows 10,10,8 - 2min / SS pike pu 8,8 + hollow hold 20s,20s - 90s / planche lean session 20 min / muscle up -> dip 2 reps"',
      'Items: {kind single, exercises [{written "ring rows", name "Ring Row"}], reps [10,10,8], restSeconds 120}; {kind superset, exercises [{written "pike pu", name "Pike Push-Up", reps [8,8]}, {written "hollow hold", name "Hollow Body Hold"}], reps [], holdSeconds [20,20], restSeconds 90}; {kind single, exercises [{written "planche lean session", name "Planche Lean"}], reps [], durationSeconds 1200}; {kind sequence, exercises [{written "muscle up", name "Muscle-Up"}, {written "dip", name "Dip"}], reps [2]}.',
      'Example 2 (different notes): "weighted dips, 15kg, 2:30min, 5,5,4 / slow archer pu, 3 - left, 3 - right, 90s / pull-ups 5@10, 4@15 - 2\u2019 / band muscle up 3,3 - 3min"',
      'Items: {exercises [{written "weighted dips", name "Dip"}], reps [5,5,4], setNotes [], weightKg 15, restSeconds 150}; {exercises [{written "archer pu", name "Archer Push-Up"}], reps [3,3], setNotes ["left","right"], notes "slow", restSeconds 90}; {exercises [{written "pull-ups", name "Pull-Up"}], reps [5,4], setWeightsKg [10,15], weightKg null, restSeconds 120}; {exercises [{written "band muscle up", name "Muscle-Up"}], reps [3,3], assistance band, assistanceNote "band", restSeconds 180}.',
    ].join('\n'),
    'This is a calisthenics trainer: when a name is ambiguous prefer the bodyweight / bar exercise (calisthenics) over gym machines or dumbbells, e.g. "pullover" on a bar = Bar Pullover. Negative / eccentric versions are separate library exercises when they exist; otherwise use the base exercise and write "negative" in notes.',
    `Today is ${today}. The title, the top-level notes and item / set notes that you write yourself are in ${languageName(lang)} (short); exercise names stay in English. Set and item notes copied from the notes (e.g. "false grip") keep their wording.`,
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
  attempts: null,
  steps: [],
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
const resolveEntry = async (
  client: Executor,
  written: string,
  modelName: string | null,
  userId?: string,
): Promise<Resolved> => {
  const candidates = (
    await searchExerciseRows(client, modelName || written, undefined, 6, userId)
  )
    .concat(
      modelName
        ? await searchExerciseRows(client, written, undefined, 3, userId)
        : [],
    )
    .filter((r, i, all) => all.findIndex((x) => x.id === r.id) === i)
    .slice(0, 6)
    .map((r) => ({ id: r.id, name: r.name }));
  const exact = modelName
    ? await resolveExerciseName(client, modelName, 1, userId)
    : null;
  // The written name is itself a library name / alias: that one is meant
  const literal = await resolveExerciseName(client, written, 1, userId);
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
  const guess = await resolveExerciseName(client, written, 0.85, userId);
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

/**
 * The session length is written on the first line ("9.11.2026 2:30h") or on a
 * line of its own ("total 90 min", "czas 1h"); timed items ("HS session 40
 * minutes") do not count.
 */
const LENGTH_RE =
  /\b\d{1,2}(?::\d{2})?\s*h\b|\b\d+\s*(?:min|minutes?|minut)\b|\b\d+\s*['\u2019]/i;
const TOTAL_RE = /^\s*(?:total|duration|czas|razem|łącznie)\b/i;

const statesSessionLength = (text: string): boolean => {
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const first = (lines[0] ?? '').replace(/\d{1,2}[./-]\d{1,2}[./-]\d{2,4}/, '');

  return (
    LENGTH_RE.test(first) ||
    lines.some((l) => TOTAL_RE.test(l) && LENGTH_RE.test(l))
  );
};

const SUPERSET_RE = /\b(?:superset|super-set|ss)\b/i;

/**
 * "A + B 6,6,6" (no rest inside) is a combo: the counts belong to the last
 * exercise, A is a lead-in done once per set. Conservative check on the pasted
 * line: one line holds every written name in order, split by exactly one "+"
 * between each, the parts before the last "+" have no digits (no own counts)
 * and the line does not say superset / SS. Returns the number of lead-ins or 0.
 */
export const leadInCount = (text: string, written: string[]): number => {
  const names = written.map((w) => w.trim().toLowerCase());
  if (names.length < 2 || names.some((n) => !n)) {
    return 0;
  }
  for (const raw of text.split('\n')) {
    const line = raw.trim().toLowerCase();
    const parts = line.split('+');
    if (parts.length !== names.length || SUPERSET_RE.test(line)) {
      continue;
    }
    if (
      names.every((n, i) => parts[i].includes(n)) &&
      parts.slice(0, -1).every((p) => !/\d/.test(p))
    ) {
      return names.length - 1;
    }
  }

  return 0;
};

type Item = QuickLogOutput['items'][number];

/**
 * Code-side fix of "A + B 6,6,6" lines (see leadInCount): when the model made
 * a superset or two single items with the same reps, the line becomes one
 * combo (sequence) whose lead-ins do 1 rep per set. Returns the items and a
 * warning for each fixed line.
 */
const normalizeComboLines = (
  items: Item[],
  text: string,
): { items: Item[]; fixed: string[] } => {
  const out: Item[] = [];
  const fixed: string[] = [];
  const asCombo = (exercises: Item['exercises'], base: Item): Item => {
    const leads = exercises.length - 1;

    return {
      ...base,
      kind: 'sequence',
      exercises: exercises.map((e, i) => ({
        ...e,
        reps: i < leads ? [1] : null,
      })),
    };
  };
  for (const item of items) {
    const prev = out[out.length - 1];
    const written = (list: Item['exercises']) => list.map((e) => e.written);
    if (
      item.kind !== 'sequence' &&
      item.exercises.length > 1 &&
      leadInCount(text, written(item.exercises)) > 0 &&
      (item.kind === 'superset' ||
        item.exercises.some(
          (e, i) =>
            i < item.exercises.length - 1 && e.reps?.some((r) => r !== 1),
        ))
    ) {
      out.push(asCombo(item.exercises, item));
      fixed.push(written(item.exercises).join(' + '));
      continue;
    }
    if (
      item.kind === 'sequence' &&
      leadInCount(text, written(item.exercises)) > 0 &&
      item.exercises
        .slice(0, -1)
        .some((e) => !e.reps || e.reps.some((r) => r !== 1))
    ) {
      // Combo kept, but the lead-ins copied the counts (or have none): 1 rep
      out.push(asCombo(item.exercises, item));
      continue;
    }
    if (
      prev &&
      item.kind === 'single' &&
      prev.kind === 'single' &&
      item.exercises.length === 1 &&
      prev.exercises.length === 1 &&
      JSON.stringify(prev.reps) === JSON.stringify(item.reps) &&
      leadInCount(text, written([...prev.exercises, ...item.exercises])) === 1
    ) {
      out[out.length - 1] = asCombo(
        [...prev.exercises, ...item.exercises],
        item,
      );
      fixed.push(written([...prev.exercises, ...item.exercises]).join(' + '));
      continue;
    }
    out.push(item);
  }

  return { items: out, fixed };
};

/** "1× Bar Pullover → 6× Straight Bar Dip" (counts of a combo with lead-ins). */
const comboNote = (
  names: string[],
  own: (number[] | null)[],
  reps: (number | null)[],
): string => {
  const last = reps.filter((r): r is number => r !== null);
  const same = last.length > 0 && last.every((r) => r === last[0]);

  return names
    .map((name, i) => {
      if (i < names.length - 1) {
        const n = own[i]?.[0];

        return n ? `${n}\u00D7 ${name}` : name;
      }

      return same ? `${last[0]}\u00D7 ${name}` : name;
    })
    .join(' \u2192 ');
};

/** Validated model output -> workout draft + review entries. */
export const buildQuickLog = async (
  client: Executor,
  output: QuickLogOutput,
  today: string,
  /** The pasted notes (only to check numbers the model claims are in them) */
  text: string,
  userId?: string,
): Promise<Omit<IQuickLogResult, 'sourceId'>> => {
  const warnings: string[] = [];
  const date = validDate(output.date);
  if (output.date && !date) {
    warnings.push(`Invalid date "${output.date}" — using today.`);
  }
  const exercises: IWorkoutExercise[] = [];
  const entries: IQuickLogEntry[] = [];
  const combos = normalizeComboLines(output.items, text);
  for (const line of combos.fixed) {
    warnings.push(
      `"${line}": done as one combo (no rest inside), counts belong to the last exercise, lead-ins 1 rep per set.`,
    );
  }

  for (const [itemIndex, item] of combos.items.entries()) {
    const rest = clampNum(item.restSeconds, MAX_SECONDS, true);
    // Negative load = assistance (e.g. "-20kg" on a machine / counterweight)
    const negative =
      item.weightKg !== null &&
      Number.isFinite(item.weightKg) &&
      item.weightKg < 0;
    const weight = negative ? null : clampNum(item.weightKg, 1000, false);
    const assistance = negative ? 'other' : (item.assistance ?? 'none');
    const assistanceNote = (
      item.assistanceNote ?? (negative ? `${item.weightKg}kg` : '')
    )
      .trim()
      .slice(0, 200);
    const setWeights = item.setWeightsKg.map((w) => clampNum(w, 1000, false));
    const setNotes = item.setNotes.map((n) => n.trim().slice(0, 500));
    const reps = item.reps.map((r) => clampNum(r, MAX_REPS, true));
    const holds = item.holdSeconds.map((h) => clampNum(h, MAX_SECONDS, false));
    const duration = clampNum(item.durationSeconds, MAX_SECONDS, true);
    if ([...reps, ...holds].some((v) => v === null)) {
      warnings.push(`Item ${itemIndex + 1}: dropped invalid numbers.`);
    }
    const set = (patch: Partial<IWorkoutSet>, i: number): IWorkoutSet => ({
      ...emptySet(),
      weightKg: setWeights[i] ?? weight,
      restSeconds: rest,
      assistance,
      assistanceNote: assistance === 'none' ? '' : assistanceNote,
      notes: setNotes[i] ?? '',
      ...patch,
    });
    const count = Math.max(reps.length, holds.length);
    if (setNotes.length > Math.max(count, 1)) {
      warnings.push(`Item ${itemIndex + 1}: more set notes than sets.`);
    }
    const finalSets: IWorkoutSet[] =
      count > 0
        ? Array.from({ length: count }, (_, i) =>
            set({ reps: reps[i] ?? null, holdSeconds: holds[i] ?? null }, i),
          )
        : [set({ durationSeconds: duration }, 0)];
    const notes = (item.notes ?? '').trim().slice(0, 1000);
    const resolved: Array<{
      written: string;
      exerciseId: string | null;
      name: string | null;
      match: QuickLogMatch;
      candidates: { id: string; name: string }[];
    }> = [];
    for (const e of item.exercises) {
      resolved.push({
        written: e.written.trim().slice(0, 200),
        ...(await resolveEntry(
          client,
          e.written,
          e.name?.trim() || null,
          userId,
        )),
      });
    }

    if (item.kind === 'sequence' && resolved.length > 1) {
      const index = exercises.length;
      // Lead-ins with own counts ("1 pullover + 6 dips"): the set reps are the
      // last exercise's; the per-exercise counts go to the note
      const own = item.exercises.map((e) =>
        e.reps
          ? e.reps
              .map((r) => clampNum(r, MAX_REPS, true))
              .filter((r): r is number => r !== null)
          : null,
      );
      // Only for "A + B 6,6,6" lines or real counts ("2 pullover + 6 dips");
      // a "->" flow of single reps gets no note
      const hasLeadIns =
        leadInCount(
          text,
          item.exercises.map((e) => e.written),
        ) > 0 || own.slice(0, -1).some((o) => o?.some((r) => r !== 1));
      const counts = hasLeadIns
        ? comboNote(
            resolved.map((r, i) => r.name ?? item.exercises[i].written),
            own,
            reps,
          )
        : '';
      exercises.push({
        id: randomUUID(),
        exerciseId: resolved[0].exerciseId ?? '',
        planExerciseId: null,
        variant: null,
        notes: [counts, notes].filter(Boolean).join('; ').slice(0, 1000),
        groupId: null,
        sequence: resolved.map((r) => r.exerciseId ?? ''),
        kind: 'sets',
        sets: finalSets.map((set, setIndex) => {
          const steps: IWorkoutSetStep[] = resolved.map((r, position) => {
            const isLast = position === resolved.length - 1;
            const ownReps = own[position];
            const repsVal = isLast
              ? (set.reps ?? null)
              : (ownReps?.[setIndex] ??
                ownReps?.[0] ??
                (hasLeadIns ? 1 : null));

            return {
              exerciseId: r.exerciseId ?? '',
              reps: repsVal,
              holdSeconds: isLast ? (set.holdSeconds ?? null) : null,
              durationSeconds: isLast ? (set.durationSeconds ?? null) : null,
            };
          });
          const last = steps[steps.length - 1];

          return {
            ...set,
            steps,
            reps: last?.reps ?? set.reps,
            holdSeconds: last?.holdSeconds ?? set.holdSeconds,
            durationSeconds: last?.durationSeconds ?? set.durationSeconds,
          };
        }),
      });
      resolved.forEach((r, position) =>
        entries.push({ exerciseIndex: index, position, ...r }),
      );

      continue;
    }
    const groupId =
      item.kind === 'superset' && resolved.length > 1 ? randomUUID() : null;
    resolved.forEach((r, position) => {
      // Superset member with its own counts ("SS pike pu 8,8 + hollow hold 20s,20s")
      const own = (item.exercises[position].reps ?? [])
        .map((v) => clampNum(v, MAX_REPS, true))
        .filter((v): v is number => v !== null);
      const sets =
        own.length > 0
          ? Array.from(
              { length: Math.max(own.length, finalSets.length) },
              (_, i) => ({
                ...(finalSets[i] ?? finalSets[0]),
                reps: own[i] ?? own[own.length - 1],
                holdSeconds: null,
                durationSeconds: null,
              }),
            )
          : finalSets.map((s) => ({ ...s }));
      entries.push({ exerciseIndex: exercises.length, position: 0, ...r });
      exercises.push({
        id: randomUUID(),
        exerciseId: r.exerciseId ?? '',
        planExerciseId: null,
        variant: null,
        notes,
        groupId,
        sequence: [],
        kind:
          !groupId &&
          sets.length === 1 &&
          sets[0].reps === null &&
          sets[0].holdSeconds === null &&
          sets[0].distanceM === null &&
          sets[0].durationSeconds !== null
            ? 'session'
            : 'sets',
        sets,
      });
    });
  }

  let duration = clampNum(output.durationMin, 1440, true);
  if (duration !== null && !statesSessionLength(text)) {
    warnings.push(
      'The notes give no session length — duration left empty (the model guessed one).',
    );
    duration = null;
  }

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
