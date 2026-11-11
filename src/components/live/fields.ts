import type { DialSpec } from './NumberDial';
import type { ExerciseMeasurement, IWorkoutSet } from '@lib/api';

import { formatClock } from './format';

export type SetField =
  | 'reps'
  | 'holdSeconds'
  | 'durationSeconds'
  | 'weightKg'
  | 'distanceM'
  | 'rpe'
  | 'rir';

const trim = (v: number) => String(Math.round(v * 100) / 100);
const secs = (v: number) => (v < 60 ? String(v) : formatClock(v));

export const FIELD_SPECS: Record<SetField, DialSpec> = {
  reps: { step: 1, min: 0, max: 300, seed: 8, format: String },
  holdSeconds: { step: 1, min: 0, max: 3600, seed: 30, format: secs },
  durationSeconds: {
    step: 5,
    min: 0,
    max: 36000,
    seed: 60,
    format: formatClock,
  },
  weightKg: { step: 1.25, min: 0, max: 400, seed: 0, format: trim },
  distanceM: { step: 10, min: 0, max: 100000, seed: 100, format: String },
  rpe: { step: 0.5, min: 1, max: 10, seed: 8, format: trim },
  rir: { step: 1, min: 0, max: 10, seed: 2, format: String },
};

/** The number the sheet opens on. */
export const primaryField = (
  measurement: ExerciseMeasurement,
  set: IWorkoutSet,
): SetField =>
  measurement === 'hold'
    ? 'holdSeconds'
    : measurement === 'distance_time' || set.durationSeconds !== null
      ? 'durationSeconds'
      : 'reps';

/** Value into the set; 0 kg means no extra load. */
export const withField = (
  set: IWorkoutSet,
  field: SetField,
  value: number,
): IWorkoutSet => ({
  ...set,
  [field]: field === 'weightKg' && value === 0 ? null : value,
});

/** RPE 8 = "2 in reserve" style hint. */
export const rpeHintKey = (rpe: number | null): string | null => {
  if (rpe === null) {
    return null;
  }
  if (rpe >= 10) {
    return 'max';
  }
  if (rpe >= 9) {
    return 'r1';
  }
  if (rpe >= 8) {
    return 'r2';
  }
  if (rpe >= 7) {
    return 'r3';
  }

  return 'easy';
};
