/**
 * Training domain (exercise library, plans, workout logs): types + zod schemas
 * shared by the local API (validation) and the frontend (forms, client).
 * Calisthenics first; `modality` / `measurement` are the extension points for gym.
 */
import { z } from 'zod';

import { LIMITS } from './limits.ts';

export const EXERCISE_MODALITIES = [
  'calisthenics',
  'gym',
  'cardio',
  'mobility',
  'other',
] as const;
export const EXERCISE_CATEGORIES = [
  'push',
  'pull',
  'legs',
  'core',
  'skill',
  'mobility',
  'explosive',
] as const;
export const EXERCISE_DIFFICULTIES = [
  'beginner',
  'intermediate',
  'advanced',
  'elite',
] as const;
export const EXERCISE_MEASUREMENTS = [
  'reps',
  'hold',
  'reps_weight',
  'distance_time',
] as const;
export const ASSISTANCE_TYPES = ['none', 'band', 'partner', 'other'] as const;

export type ExerciseModality = (typeof EXERCISE_MODALITIES)[number];
export type ExerciseCategory = (typeof EXERCISE_CATEGORIES)[number];
export type ExerciseDifficulty = (typeof EXERCISE_DIFFICULTIES)[number];
export type ExerciseMeasurement = (typeof EXERCISE_MEASUREMENTS)[number];
export type AssistanceType = (typeof ASSISTANCE_TYPES)[number];

const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const text = (max: number) => z.string().trim().max(max);
/** Non-negative finite number up to `max`, or null. */
const optNumber = (max: number) =>
  z.number().finite().min(0).max(max).nullable();
/** Non-negative whole number up to `max`, or null. */
const optInt = (max: number) => z.number().int().min(0).max(max).nullable();

// Exercise library

export const exerciseInputSchema = z.object({
  name: text(120).min(1),
  modality: z.enum(EXERCISE_MODALITIES),
  category: z.enum(EXERCISE_CATEGORIES),
  muscles: z.array(text(60)).max(20),
  musclesPrimary: z.array(text(60)).max(20).default([]),
  equipment: z.array(text(60)).max(20),
  family: text(120).nullable(),
  difficulty: z.enum(EXERCISE_DIFFICULTIES).nullable(),
  measurement: z.enum(EXERCISE_MEASUREMENTS),
  description: text(2000),
  variants: z.array(text(200)).max(20),
  prevExerciseId: z.string().nullable(),
  nextExerciseId: z.string().nullable(),
  archived: z.boolean(),
});

export type IExerciseInput = z.infer<typeof exerciseInputSchema>;

/** Id a client may choose for a new custom exercise (offline create, idempotent replay). */
export const EXERCISE_CLIENT_ID_RE = /^custom-[0-9a-fA-F-]{36}$/;

/** POST /api/exercises: the exercise plus an optional client-chosen id. */
export const exerciseCreateSchema = exerciseInputSchema.extend({
  clientId: z.string().regex(EXERCISE_CLIENT_ID_RE).nullish(),
});

/** PUT /api/exercises/:id/aliases (alternative names, matched like the name). */
export const exerciseAliasesSchema = z.object({
  aliases: z.array(text(80).min(1)).max(30),
});

/** PUT /api/exercises/:id/hidden (hide / unhide an exercise for the account). */
export const exerciseHiddenSchema = z.object({
  hidden: z.boolean(),
});

export interface IExerciseLink {
  source: string;
  type: string;
  url: string;
  license: string | null;
}

export interface IExercise extends IExerciseInput {
  id: string;
  aliases: string[];
  source: string;
  sourceLicense: string | null;
  sourceUrl: string | null;
  links: IExerciseLink[];
  isCustom: boolean;
  updatedAt: string;
  deletedAt: string | null;
}

/** Incremental library sync. `etag` is `"max(updated_at):count"` (all rows). */
export interface IExerciseSync {
  etag: string;
  updatedAt: string;
  count: number;
  changed: IExercise[];
  deleted: string[];
}

// Training plans

export const planExerciseSchema = z.object({
  id: z.string().min(1).max(64),
  exerciseId: z.string().min(1),
  variant: text(200).nullable(),
  targetSets: optInt(LIMITS.plannedSets.max),
  targetRepsMin: optInt(LIMITS.reps.max),
  targetRepsMax: optInt(LIMITS.reps.max),
  targetHoldMin: optNumber(LIMITS.durationSeconds.max),
  targetHoldMax: optNumber(LIMITS.durationSeconds.max),
  targetWeightKg: optNumber(LIMITS.loadKg.max),
  targetRpe: z.number().min(0).max(10).nullable(),
  restSeconds: optInt(LIMITS.restSeconds.max),
  progressionTarget: text(500),
  notes: text(1000),
});

export const planDaySchema = z.object({
  id: z.string().min(1).max(64),
  week: z.number().int().positive().nullable(),
  name: text(120).min(1),
  notes: text(1000),
  exercises: z.array(planExerciseSchema).max(40),
});

export const planInputSchema = z.object({
  /** Client-generated id so a retried create does not duplicate the plan. */
  id: z.string().min(1).max(64).optional(),
  name: text(120).min(1),
  goal: text(500),
  notes: text(2000),
  startDate: DATE.nullable(),
  endDate: DATE.nullable(),
  weeks: z.number().int().positive().max(104).nullable(),
  isActive: z.boolean(),
  days: z.array(planDaySchema).max(60),
});

export type IPlanExercise = z.infer<typeof planExerciseSchema>;
export type IPlanDay = z.infer<typeof planDaySchema>;
export type ITrainingPlanInput = z.infer<typeof planInputSchema>;

export interface ITrainingPlan extends ITrainingPlanInput {
  id: string;
  createdAt: string;
  updatedAt: string;
}

/** Chat-proposed plan (resolved library ids + display names). Saved only on click. */
export interface IProposedPlanExercise extends IPlanExercise {
  exerciseName: string;
  measurement: ExerciseMeasurement;
}

export interface IProposedPlanDay extends Omit<IPlanDay, 'exercises'> {
  exercises: IProposedPlanExercise[];
}

export interface IProposedTrainingPlan extends ITrainingPlanInput {
  days: IProposedPlanDay[];
  rationale: string;
  /** Set on the client after the owner saves the plan. */
  savedPlanId?: string;
}

/** Drop display-only fields so the payload matches `planInputSchema`. */
export const proposedPlanToInput = (
  proposed: IProposedTrainingPlan,
): ITrainingPlanInput => ({
  name: proposed.name,
  goal: proposed.goal,
  notes: proposed.notes,
  startDate: proposed.startDate,
  endDate: proposed.endDate,
  weeks: proposed.weeks,
  isActive: false,
  days: proposed.days.map((day) => ({
    id: day.id,
    week: day.week,
    name: day.name,
    notes: day.notes,
    exercises: day.exercises.map((ex) => ({
      id: ex.id,
      exerciseId: ex.exerciseId,
      variant: ex.variant,
      targetSets: ex.targetSets,
      targetRepsMin: ex.targetRepsMin,
      targetRepsMax: ex.targetRepsMax,
      targetHoldMin: ex.targetHoldMin,
      targetHoldMax: ex.targetHoldMax,
      targetWeightKg: ex.targetWeightKg,
      targetRpe: ex.targetRpe,
      restSeconds: ex.restSeconds,
      progressionTarget: ex.progressionTarget,
      notes: ex.notes,
    })),
  })),
});

export interface ITrainingPlanSummary {
  id: string;
  name: string;
  goal: string;
  startDate: string | null;
  endDate: string | null;
  weeks: number | null;
  isActive: boolean;
  dayCount: number;
  updatedAt: string;
}

// Workout logs

/** Per-movement values inside a combo set; [] = single-value / legacy set. */
export const workoutSetStepSchema = z.object({
  exerciseId: z.string().min(1),
  reps: optInt(LIMITS.reps.max),
  holdSeconds: optNumber(LIMITS.durationSeconds.max),
  durationSeconds: optInt(LIMITS.durationSeconds.max),
});

export const workoutSetSchema = z.object({
  isWarmup: z.boolean(),
  reps: optInt(LIMITS.reps.max),
  holdSeconds: optNumber(LIMITS.durationSeconds.max),
  weightKg: optNumber(LIMITS.loadKg.max),
  distanceM: optNumber(LIMITS.distanceM.max),
  durationSeconds: optInt(LIMITS.durationSeconds.max),
  assistance: z.enum(ASSISTANCE_TYPES),
  assistanceNote: text(200),
  rpe: z.number().min(0).max(10).nullable(),
  rir: z.number().int().min(0).max(10).nullable(),
  restSeconds: optInt(LIMITS.restSeconds.max),
  notes: text(500),
  /** Optional attempt count for a session/block (kind = session). */
  attempts: optInt(LIMITS.attempts.max)
    .optional()
    .transform((value) => value ?? null),
  /** Per-step reps/duration for a combo; omitted or [] on older clients. */
  steps: z
    .array(workoutSetStepSchema)
    .max(20)
    .nullish()
    .transform((value) => value ?? []),
});

export const workoutExerciseSchema = z.object({
  id: z.string().min(1).max(64),
  exerciseId: z.string().min(1),
  planExerciseId: z.string().nullable(),
  variant: text(200).nullable(),
  notes: text(1000),
  /** Same id = done together (superset / pair) */
  groupId: z.string().max(64).nullable().default(null),
  /** Exercise ids done in order as one set (combo / flow); [] = single exercise */
  sequence: z.array(z.string().min(1)).max(20).default([]),
  /** sets = normal / super / combo sets; session = one timed block. */
  kind: z.enum(['sets', 'session']).default('sets'),
  sets: z.array(workoutSetSchema).max(50),
});

export const workoutInputSchema = z.object({
  /** Client-generated id so a retried create / finish does not duplicate. */
  id: z.string().min(1).max(64).optional(),
  date: DATE,
  title: text(120),
  categoryId: z.string().nullable(),
  calendarEntryId: z.string().nullable(),
  planDayId: z.string().nullable(),
  durationMin: z.number().int().nonnegative().max(1440).nullable(),
  rpe: z.number().min(0).max(10).nullable(),
  notes: text(4000),
  exercises: z.array(workoutExerciseSchema).max(60),
  /** Quick log source record to link on the first save (create only) */
  sourceId: z.string().min(1).max(64).nullable().optional(),
});

export type IWorkoutSetStep = z.infer<typeof workoutSetStepSchema>;
export type IWorkoutSet = z.infer<typeof workoutSetSchema>;
export type IWorkoutExercise = z.infer<typeof workoutExerciseSchema>;
export type IWorkoutInput = z.infer<typeof workoutInputSchema>;

export interface IWorkout extends IWorkoutInput {
  id: string;
  createdAt: string;
  updatedAt: string;
}

export interface IWorkoutSummary {
  id: string;
  date: string;
  title: string;
  categoryId: string | null;
  /** Calendar activity this session belongs to (shown as one merged event). */
  calendarEntryId: string | null;
  planDayId: string | null;
  planDayName: string | null;
  planName: string | null;
  durationMin: number | null;
  rpe: number | null;
  exerciseCount: number;
  setCount: number;
  /** Exercise names in order (for list display). */
  exerciseNames: string[];
  /** Exercise ids in the same order (for the exercise cards). */
  exerciseIds: string[];
  /** Non-empty set notes, distinct, in order ("Exercise set N: note"). */
  setNotes: string[];
}

// AI plan adjustment (proposal -> owner accepts / rejects)

export const PLAN_CHANGE_OPS = ['update', 'add', 'remove', 'replace'] as const;
export type PlanChangeOp = (typeof PLAN_CHANGE_OPS)[number];

/** Plan exercise target fields the AI may change. */
export const PLAN_TARGET_FIELDS = [
  'targetSets',
  'targetRepsMin',
  'targetRepsMax',
  'targetHoldMin',
  'targetHoldMax',
  'targetWeightKg',
  'targetRpe',
  'restSeconds',
  'progressionTarget',
] as const;
export type PlanTargetField = (typeof PLAN_TARGET_FIELDS)[number];

export interface IPlanFieldChange {
  field: PlanTargetField;
  before: number | string | null;
  after: number | string | null;
}

/** One validated change, resolved to real ids. */
export interface IPlanChange {
  op: PlanChangeOp;
  dayId: string;
  dayName: string;
  /** Existing plan exercise (update / remove / replace) */
  planExerciseId: string | null;
  exerciseName: string;
  /** New exercise (add / replace) */
  newExerciseId: string | null;
  newExerciseName: string | null;
  fields: IPlanFieldChange[];
  reason: string;
}

export interface IPlanProposal {
  id: number;
  planId: string;
  planUpdatedAt: string;
  provider: string;
  model: string;
  instructions: string;
  summary: string;
  changes: IPlanChange[];
  /** Suggestions that did not match the plan / library, with the reason */
  dropped: { suggestion: string; reason: string }[];
  status: 'pending' | 'accepted' | 'rejected';
  accepted: number[] | null;
  createdAt: string;
  decidedAt: string | null;
}
