/**
 * Request bodies of the data routes (`server/routes/data.ts`): zod schemas
 * shared by the API server. Error messages keep the wording the routes
 * returned before the migration to schemas, so clients see the same text.
 */
import { z } from 'zod';

import { birthDateError } from './age.ts';
import { EXERCISE_DATASETS } from './exerciseTokens.ts';
import { inRange, LIMITS, parseDecimalText } from './limits.ts';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const addIssue = (
  ctx: z.RefinementCtx,
  message: string,
  path: Array<string | number>,
): void => {
  ctx.addIssue({ code: 'custom', message, path });
};

const bodyWeightMessage = `Weight must be between ${LIMITS.bodyWeightKg.min} and ${LIMITS.bodyWeightKg.max} kg`;

/** null / undefined / 0 (cleared) or a plausible body weight. */
const isBodyWeightOrNull = (value: unknown): boolean =>
  value === undefined ||
  value === null ||
  value === 0 ||
  inRange(value, LIMITS.bodyWeightKg.min, LIMITS.bodyWeightKg.max);

/** null / undefined or a number in [0, max]. */
const isCapped = (value: unknown, max: number): boolean =>
  value === undefined || value === null || inRange(value, 0, max);

/** Range error of the numeric profile texts (age/height/weight), or null. */
const personNumbersIssue = (input: {
  name?: string;
  lastName?: string;
  age?: string;
  height?: string;
  weight?: string;
}): string | null => {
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
      return bodyWeightMessage;
    }
  }

  return null;
};

const personFields = {
  name: z.string({ error: 'Invalid name' }).optional(),
  lastName: z.string({ error: 'Invalid lastName' }).optional(),
  age: z.string({ error: 'Invalid age' }).optional(),
  height: z.string({ error: 'Invalid height' }).optional(),
  sex: z.enum(['', 'male', 'female'], { error: 'Invalid sex' }).optional(),
  weight: z.string({ error: 'Invalid weight' }).optional(),
  birthDate: z.string({ error: 'Invalid birthDate' }).nullable().optional(),
  activity: z.number({ error: 'Invalid activity' }).nullable().optional(),
  exerciseCollections: z
    .array(z.enum(EXERCISE_DATASETS, { error: 'Invalid exerciseCollections' }))
    .optional(),
};

const personRefine =
  (requireName: boolean) =>
  (
    input: z.infer<z.ZodObject<typeof personFields>>,
    ctx: z.RefinementCtx,
  ): void => {
    if (requireName && !input.name?.trim()) {
      addIssue(ctx, 'Name is required', ['name']);

      return;
    }
    if (input.name !== undefined && !input.name.trim()) {
      addIssue(ctx, 'Name cannot be empty', ['name']);

      return;
    }
    if (input.birthDate) {
      const birthDateIssue = birthDateError(input.birthDate);
      if (birthDateIssue) {
        addIssue(ctx, birthDateIssue, ['birthDate']);

        return;
      }
    }
    const numbersIssue = personNumbersIssue(input);
    if (numbersIssue) {
      addIssue(ctx, numbersIssue, []);

      return;
    }
    if (
      input.activity !== undefined &&
      input.activity !== null &&
      (Number.isNaN(input.activity) || input.activity < 1 || input.activity > 3)
    ) {
      addIssue(ctx, 'Invalid activity', ['activity']);
    }
  };

/** Person profile accepted when creating a person (a name is required). */
export const createPersonInputSchema = z
  .object(personFields)
  .superRefine(personRefine(true));

/** Person profile fields accepted when editing a person. */
export const updatePersonInputSchema = z
  .object(personFields)
  .superRefine(personRefine(false));

export type IPersonInputData = z.infer<typeof createPersonInputSchema>;

/**
 * Profile settings body. The remaining fields pass through untouched (the
 * repository reads them); only `birthDate` is constrained, as before.
 */
export const userSettingsSchema = z
  .looseObject({
    birthDate: z.string({ error: 'Invalid birthDate' }).nullable().optional(),
    exerciseCollections: z
      .array(
        z.enum(EXERCISE_DATASETS, { error: 'Invalid exerciseCollections' }),
      )
      .optional(),
  })
  .superRefine((settings, ctx) => {
    if (settings.birthDate) {
      const birthDateIssue = birthDateError(settings.birthDate);
      if (birthDateIssue) {
        addIssue(ctx, birthDateIssue, ['birthDate']);
      }
    }
  });

const optionalNumber = (field: string) =>
  z
    .number({ error: `Invalid ${field}` })
    .finite()
    .nullable()
    .optional();

/** One diary row patch (the batch and single-entry endpoints). */
export const diaryPatchSchema = z
  .object({
    id: z.number({ error: 'Invalid id' }).nullable().optional(),
    clientUuid: z
      .string({ error: 'Invalid clientUuid' })
      .trim()
      .min(1, 'Invalid clientUuid')
      .max(128, 'Invalid clientUuid')
      .nullable()
      .optional(),
    date: z.string({ error: 'Invalid date' }),
    weight: optionalNumber('weight'),
    kcal: optionalNumber('kcal'),
    protein: optionalNumber('protein'),
    fat: optionalNumber('fat'),
    carbs: optionalNumber('carbs'),
    healthWeight: optionalNumber('healthWeight'),
    completed: z.boolean({ error: 'Invalid completed' }).optional(),
    source: z.enum(['app', 'health'], { error: 'Invalid source' }).optional(),
  })
  .superRefine((input, ctx) => {
    if (!DATE_RE.test(input.date.split('T')[0] ?? '')) {
      addIssue(ctx, 'Invalid date', ['date']);

      return;
    }
    if (input.id != null && (!Number.isInteger(input.id) || input.id < 0)) {
      addIssue(ctx, 'Invalid id', ['id']);

      return;
    }
    if (!isBodyWeightOrNull(input.weight)) {
      addIssue(ctx, bodyWeightMessage, ['weight']);

      return;
    }
    if (!isCapped(input.kcal, LIMITS.diaryKcal.max)) {
      addIssue(ctx, `kcal must be between 0 and ${LIMITS.diaryKcal.max}`, [
        'kcal',
      ]);

      return;
    }
    for (const field of ['protein', 'fat', 'carbs'] as const) {
      if (!isCapped(input[field], LIMITS.diaryMacroGrams.max)) {
        addIssue(
          ctx,
          `${field} must be between 0 and ${LIMITS.diaryMacroGrams.max}`,
          [field],
        );

        return;
      }
    }
    if (!isBodyWeightOrNull(input.healthWeight)) {
      addIssue(ctx, bodyWeightMessage.replace('Weight', 'healthWeight'), [
        'healthWeight',
      ]);
    }
  });

export type IDiaryPatchData = z.infer<typeof diaryPatchSchema>;

/** Batch body: a bare array of patches, or `{ entries: [...] }`. */
export const diaryEntriesBatchSchema = z.union([
  z.array(z.unknown()),
  z.looseObject({ entries: z.array(z.unknown()).optional() }),
]);

/** Any preferences object (its fields are read by the repository). */
export const userPreferencesSchema = z.looseObject({});

/** Diary / categories / messages bodies: a plain array of rows. */
export const jsonArraySchema = z.array(z.unknown());

/** Calendar entry creation: `{ date, entry }` with a typed entry. */
export const calendarEntryCreateSchema = z
  .object({
    date: z.string({ error: 'Invalid entry' }),
    entry: z
      .looseObject({
        type: z.string({ error: 'Invalid entry type' }),
        id: z
          .string({ error: 'Invalid entry id' })
          .trim()
          .min(1, 'Invalid entry id')
          .max(128, 'Invalid entry id')
          .optional(),
        clientUuid: z
          .string({ error: 'Invalid clientUuid' })
          .trim()
          .min(1, 'Invalid clientUuid')
          .max(128, 'Invalid clientUuid')
          .nullable()
          .optional(),
      })
      .optional(),
  })
  .superRefine((input, ctx) => {
    if (!DATE_RE.test(input.date) || !input.entry) {
      addIssue(ctx, 'Invalid entry', ['date']);

      return;
    }
    if (input.entry.type !== 'activity' && input.entry.type !== 'custom') {
      addIssue(ctx, 'Invalid entry type', ['entry', 'type']);
    }
  });

/** True for a `YYYY-MM-DD` that is a real calendar day. */
const isCalendarDay = (value: string): boolean => {
  if (!DATE_RE.test(value)) {
    return false;
  }
  const day = new Date(`${value}T00:00:00Z`);

  return (
    !Number.isNaN(day.getTime()) && day.toISOString().slice(0, 10) === value
  );
};

/** Calendar entry patch: note, time window and, to move the entry, its day. */
export const calendarEntryPatchSchema = z.looseObject({
  date: z
    .string({ error: 'Invalid date' })
    .refine(isCalendarDay, 'Invalid date')
    .optional(),
  note: z.string({ error: 'Invalid note' }).optional(),
  time: z.string({ error: 'Invalid time' }).nullable().optional(),
  timeEnd: z.string({ error: 'Invalid timeEnd' }).nullable().optional(),
});

/** Calendar day note body. */
export const calendarNoteSchema = z.object({
  note: z.string({ error: 'Invalid note' }),
});

/** Optional inclusive `from`/`to` date range for calendar list queries. */
export const calendarDateRangeQuerySchema = z
  .object({
    from: z
      .string({ error: 'Invalid date' })
      .regex(DATE_RE, 'Invalid date')
      .optional(),
    to: z
      .string({ error: 'Invalid date' })
      .regex(DATE_RE, 'Invalid date')
      .optional(),
  })
  .superRefine((input, ctx) => {
    if (input.from && input.to && input.from > input.to) {
      addIssue(ctx, 'Invalid date range', []);
    }
  });

/**
 * Sync-conflict resolve body (POST /people/:personId/sync-conflicts/:recordId/resolve):
 * `:recordId` in the URL is the record to keep; `dropId` is the conflicting
 * record to soft-delete. Diary ids are positive integers, calendar ids are
 * entry id strings.
 */
export const syncConflictResolveSchema = z
  .object({
    table: z.enum(['diary', 'calendar'], { error: 'Invalid table' }),
    dropId: z.union([z.number(), z.string()], {
      error: 'Invalid dropId',
    }),
  })
  .superRefine((input, ctx) => {
    if (input.table === 'diary') {
      if (
        typeof input.dropId !== 'number' ||
        !Number.isInteger(input.dropId) ||
        input.dropId < 1
      ) {
        addIssue(ctx, 'Invalid dropId', ['dropId']);
      }

      return;
    }
    if (
      typeof input.dropId !== 'string' ||
      !input.dropId.trim() ||
      input.dropId.trim().length > 128
    ) {
      addIssue(ctx, 'Invalid dropId', ['dropId']);
    }
  });

export type ISyncConflictResolveData = z.infer<
  typeof syncConflictResolveSchema
>;
