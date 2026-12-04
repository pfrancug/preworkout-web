/**
 * Apple Health sync (iOS app <-> server): request schemas and response types.
 * The iOS app reads HealthKit, filters out what it wrote itself, and sends
 * idempotent batches keyed by HealthKit UUID (steps: date + hour).
 */
import { z } from 'zod';

import { LIMITS } from './limits.ts';

export const HEALTH_SAMPLE_TYPES = [
  'weight',
  'kcal',
  'protein',
  'fat',
  'carbs',
] as const;
export type HealthSampleType = (typeof HEALTH_SAMPLE_TYPES)[number];
export const HEALTH_NUTRITION_TYPES = [
  'kcal',
  'protein',
  'fat',
  'carbs',
] as const;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const date = z.string().regex(DATE_RE, 'YYYY-MM-DD');
const isoTime = z.string().min(10).max(40);
const uuid = z.string().min(1).max(64);
const text = (max: number) => z.string().max(max).optional().default('');
const optionalNumber = (max: number) =>
  z.number().finite().min(0).max(max).nullable().optional();

/** Max objects in one PUT (the app sends batches of up to 500). */
export const HEALTH_BATCH_MAX = 2000;

export const healthSampleSchema = z
  .object({
    uuid,
    type: z.enum(HEALTH_SAMPLE_TYPES),
    date,
    start: isoTime,
    end: isoTime,
    value: z.number().finite().min(0).max(LIMITS.diaryKcal.max),
    sourceName: text(120),
    sourceBundle: text(200),
  })
  .refine(
    (s) =>
      s.type !== 'weight' ||
      (s.value >= LIMITS.bodyWeightKg.min &&
        s.value <= LIMITS.bodyWeightKg.max),
    { message: 'weight out of range', path: ['value'] },
  );

export const healthSamplesBatchSchema = z.object({
  samples: z.array(healthSampleSchema).max(HEALTH_BATCH_MAX).default([]),
  deleted: z.array(uuid).max(HEALTH_BATCH_MAX).default([]),
});

/** One device-local day of hourly step counts (index = hour, 24 values). */
export const healthStepsDaySchema = z.object({
  date,
  hours: z.array(z.number().int().min(0).max(200_000)).length(24),
});

export const healthStepsBatchSchema = z.object({
  days: z.array(healthStepsDaySchema).max(1000),
});

export const healthWorkoutSchema = z.object({
  uuid,
  date,
  start: isoTime,
  end: isoTime,
  activityType: z.number().int().min(0).max(100_000),
  activityName: text(60),
  durationSec: z
    .number()
    .finite()
    .min(0)
    .max(14 * 86_400),
  kcal: optionalNumber(100_000),
  distanceM: optionalNumber(5_000_000),
  avgHr: optionalNumber(300),
  maxHr: optionalNumber(300),
  minHr: optionalNumber(300),
  elevationM: optionalNumber(100_000),
  stepCount: optionalNumber(1_000_000),
  swimStrokes: optionalNumber(1_000_000),
  indoor: z.boolean().nullable().optional(),
  sourceName: text(120),
  sourceBundle: text(200),
  device: text(120),
  metadata: z
    .record(
      z.string().max(80),
      z.union([z.string().max(200), z.number(), z.boolean()]),
    )
    .optional(),
});

export const healthWorkoutsBatchSchema = z.object({
  workouts: z.array(healthWorkoutSchema).max(HEALTH_BATCH_MAX).default([]),
  deleted: z.array(uuid).max(HEALTH_BATCH_MAX).default([]),
});

export type IHealthSampleInput = z.infer<typeof healthSampleSchema>;
export type IHealthStepsDay = z.infer<typeof healthStepsDaySchema>;
export type IHealthWorkoutInput = z.infer<typeof healthWorkoutSchema>;

/** One weight reading from Health (`GET /health/days`). */
export interface IHealthWeight {
  value: number;
  at: string;
  sourceName: string;
}

/** Per-day Health totals (`GET /health/days`). */
export interface IHealthDay {
  date: string;
  steps: number | null;
  kcal: number | null;
  protein: number | null;
  fat: number | null;
  carbs: number | null;
  weights: IHealthWeight[];
  workouts: number;
}

export interface IHealthStepsHour {
  date: string;
  hour: number;
  steps: number;
}

export interface IHealthWorkout {
  uuid: string;
  date: string;
  start: string;
  end: string;
  activityType: number;
  activityName: string;
  durationSec: number;
  kcal: number | null;
  distanceM: number | null;
  avgHr: number | null;
  maxHr: number | null;
  minHr: number | null;
  elevationM: number | null;
  stepCount: number | null;
  swimStrokes: number | null;
  indoor: boolean | null;
  sourceName: string;
  device: string;
}

/** A PreWorkout workout the app mirrors to Health as an HKWorkout (duration only). */
export interface IHealthExportWorkout {
  id: string;
  date: string;
  title: string;
  durationMin: number | null;
  createdAt: string;
  updatedAt: string;
}
