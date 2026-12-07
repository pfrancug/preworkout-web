/**
 * Chat tool: the model proposes a new training plan (names in, library ids
 * out). Nothing is written — the owner saves it from the chat card.
 */
import type {
  ExerciseMeasurement,
  IProposedTrainingPlan,
} from '../../shared/training.ts';
import type { Executor } from '../sql.ts';

import { randomUUID } from 'node:crypto';
import { z } from 'zod';

import { todayKey } from '../analytics/index.ts';
import { queryOne } from '../sql.ts';
import { resolveExerciseName } from './knowledge.ts';

const optNum = z.number().finite().nonnegative().nullable().optional();
const optInt = z.number().int().nonnegative().nullable().optional();

const proposedExerciseSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .describe('Library exercise name (English, canonical spelling)'),
  variant: z.string().trim().max(200).nullable().optional(),
  targetSets: optInt,
  targetRepsMin: optInt,
  targetRepsMax: optInt,
  targetHoldMin: optNum.describe('Hold target, seconds'),
  targetHoldMax: optNum.describe('Hold target, seconds'),
  targetWeightKg: optNum.describe('Added load in kg'),
  targetRpe: z.number().min(0).max(10).nullable().optional(),
  restSeconds: optInt,
  progressionTarget: z.string().trim().max(500).optional(),
  notes: z.string().trim().max(1000).optional(),
});

const proposedDaySchema = z.object({
  week: z
    .number()
    .int()
    .positive()
    .nullable()
    .optional()
    .describe(
      'Week number in the cycle, or null if the day repeats every week',
    ),
  name: z.string().trim().min(1).max(120),
  notes: z.string().trim().max(1000).optional(),
  exercises: z.array(proposedExerciseSchema).min(1).max(40),
});

export const proposePlanInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  goal: z.string().trim().max(500).optional(),
  notes: z.string().trim().max(2000).optional(),
  weeks: z
    .number()
    .int()
    .positive()
    .max(104)
    .nullable()
    .optional()
    .describe('Cycle length in weeks; omit to default from the days or 4'),
  startDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  rationale: z
    .string()
    .trim()
    .max(2000)
    .optional()
    .describe('2-4 sentences: why this plan, shown on the card'),
  days: z.array(proposedDaySchema).min(1).max(60),
});

export type ProposePlanInput = z.infer<typeof proposePlanInputSchema>;

export interface ProposePlanSink {
  proposedPlan?: IProposedTrainingPlan;
}

const MEASUREMENT_SQL = `SELECT id, name, measurement FROM exercises WHERE id = ?`;

const clamp = (n: number | null | undefined): number | null =>
  n === null || n === undefined || !Number.isFinite(n) || n < 0 ? null : n;

const clampInt = (n: number | null | undefined): number | null => {
  const v = clamp(n);

  return v === null ? null : Math.round(v);
};

/** Resolve library names, assign ids, never write. */
export const resolveProposedPlan = async (
  client: Executor,
  input: ProposePlanInput,
  userId?: string,
): Promise<
  | { ok: true; proposal: IProposedTrainingPlan }
  | {
      ok: false;
      unresolved: { name: string; hint?: string }[];
      error: string;
    }
> => {
  const unresolved: { name: string; hint?: string }[] = [];
  const days: IProposedTrainingPlan['days'] = [];

  for (const day of input.days) {
    const exercises: IProposedTrainingPlan['days'][number]['exercises'] = [];
    for (const ex of day.exercises) {
      const hit = await resolveExerciseName(client, ex.name, 0.5, userId);
      if (!hit) {
        unresolved.push({
          name: ex.name,
          hint: 'Not found in the library. Call search_exercises and use an exact returned name.',
        });
        continue;
      }
      const row = await queryOne<{
        id: string;
        name: string;
        measurement: ExerciseMeasurement;
      }>(client, MEASUREMENT_SQL, [hit.id]);
      exercises.push({
        id: randomUUID(),
        exerciseId: hit.id,
        exerciseName: hit.name,
        measurement: row?.measurement ?? 'reps',
        variant: ex.variant ?? null,
        targetSets: clampInt(ex.targetSets),
        targetRepsMin: clampInt(ex.targetRepsMin),
        targetRepsMax: clampInt(ex.targetRepsMax),
        targetHoldMin: clamp(ex.targetHoldMin),
        targetHoldMax: clamp(ex.targetHoldMax),
        targetWeightKg: clamp(ex.targetWeightKg),
        targetRpe: clamp(ex.targetRpe),
        restSeconds: clampInt(ex.restSeconds),
        progressionTarget: (ex.progressionTarget ?? '').slice(0, 500),
        notes: (ex.notes ?? '').slice(0, 1000),
      });
    }
    days.push({
      id: randomUUID(),
      week: day.week ?? null,
      name: day.name,
      notes: (day.notes ?? '').slice(0, 1000),
      exercises,
    });
  }

  if (unresolved.length > 0) {
    return {
      ok: false,
      unresolved,
      error: `Could not resolve ${unresolved.length} exercise name(s): ${unresolved.map((u) => u.name).join(', ')}. Search the library and call this tool again with exact names.`,
    };
  }

  const weekNums = days
    .map((d) => d.week)
    .filter((w): w is number => w !== null);
  const weeks =
    input.weeks ?? (weekNums.length > 0 ? Math.max(...weekNums) : 4);

  const proposal: IProposedTrainingPlan = {
    name: input.name,
    goal: (input.goal ?? '').slice(0, 500),
    notes: (input.notes ?? '').slice(0, 2000),
    startDate: input.startDate ?? todayKey(),
    endDate: null,
    weeks,
    isActive: false,
    rationale: (input.rationale ?? '').slice(0, 2000),
    days,
  };

  return { ok: true, proposal };
};
