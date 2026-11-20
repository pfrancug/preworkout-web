/**
 * Helpers for combo (sequence) set steps: per-movement reps / duration
 * stored on IWorkoutSet.steps. Shared by the API and the web client.
 */
import type {
  ExerciseMeasurement,
  IWorkoutSet,
  IWorkoutSetStep,
} from './training.ts';

export const isComboSequence = (sequence: string[]): boolean =>
  sequence.length > 1;

/** Compact value of one step: "1", "20s", "45s", or "–" if empty. */
export const formatStepValue = (
  step: Pick<IWorkoutSetStep, 'reps' | 'holdSeconds' | 'durationSeconds'>,
  empty = '–',
): string => {
  if (step.reps !== null) {
    return String(step.reps);
  }
  if (step.holdSeconds !== null) {
    return `${step.holdSeconds}s`;
  }
  if (step.durationSeconds !== null) {
    return `${step.durationSeconds}s`;
  }

  return empty;
};

/** "1 / 5 / 1" when steps exist; otherwise null so the caller can fall back. */
export const formatSetSteps = (
  set: IWorkoutSet,
  empty = '–',
): string | null => {
  if (!set.steps?.length) {
    return null;
  }

  return set.steps.map((step) => formatStepValue(step, empty)).join(' / ');
};

const asStep = (
  exerciseId: string,
  src?: Partial<IWorkoutSetStep> | null,
): IWorkoutSetStep => ({
  exerciseId,
  reps: src?.reps ?? null,
  holdSeconds: src?.holdSeconds ?? null,
  durationSeconds: src?.durationSeconds ?? null,
});

const isStep = (value: unknown): value is IWorkoutSetStep => {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const row = value as Partial<IWorkoutSetStep>;

  return typeof row.exerciseId === 'string' && row.exerciseId.length > 0;
};

/** Drop malformed entries; keep unknown extras out of the payload. */
export const sanitizeSteps = (raw: unknown): IWorkoutSetStep[] => {
  if (!Array.isArray(raw)) {
    return [];
  }

  return raw.filter(isStep).map((step) => asStep(step.exerciseId, step));
};

/**
 * Align stored steps to the combo sequence (by index when the id matches,
 * otherwise by exercise id). Empty when this is not a combo or there are
 * no stored steps (legacy single-value combo).
 */
export const normalizeSetSteps = (
  sequence: string[],
  set: Pick<IWorkoutSet, 'steps'>,
): IWorkoutSetStep[] => {
  if (!isComboSequence(sequence) || !set.steps?.length) {
    return [];
  }

  return sequence.map((exerciseId, index) => {
    const byIndex = set.steps[index];
    const source =
      byIndex?.exerciseId === exerciseId
        ? byIndex
        : (set.steps.find((step) => step.exerciseId === exerciseId) ?? byIndex);

    return asStep(exerciseId, source);
  });
};

/**
 * Copy last-step measurement onto the top-level set fields so older clients
 * that only read reps / holdSeconds / durationSeconds still see a value
 * (the last movement, matching the previous "counted exercise" rule).
 */
export const applyStepsToSet = (
  set: IWorkoutSet,
  sequence: string[],
): IWorkoutSet => {
  const steps = normalizeSetSteps(sequence, set);
  if (steps.length === 0) {
    return { ...set, steps: set.steps?.length ? sanitizeSteps(set.steps) : [] };
  }
  const last = steps[steps.length - 1];

  return {
    ...set,
    steps,
    reps: last.reps,
    holdSeconds: last.holdSeconds,
    durationSeconds: last.durationSeconds,
  };
};

const defaultStep = (
  exerciseId: string,
  measurement: ExerciseMeasurement,
  hint?: IWorkoutSet | IWorkoutSetStep | null,
): IWorkoutSetStep => {
  if (measurement === 'hold') {
    return {
      exerciseId,
      reps: null,
      holdSeconds:
        hint && 'holdSeconds' in hint && hint.holdSeconds !== null
          ? hint.holdSeconds
          : 1,
      durationSeconds: null,
    };
  }
  if (measurement === 'distance_time') {
    return {
      exerciseId,
      reps: null,
      holdSeconds: null,
      durationSeconds:
        hint && 'durationSeconds' in hint && hint.durationSeconds !== null
          ? hint.durationSeconds
          : 1,
    };
  }

  return {
    exerciseId,
    reps: hint && 'reps' in hint && hint.reps !== null ? hint.reps : 1,
    holdSeconds: null,
    durationSeconds: null,
  };
};

/** Fresh per-step values for a combo, prefilling from a previous set when present. */
export const defaultComboSteps = (
  sequence: string[],
  measurementOf: (exerciseId: string) => ExerciseMeasurement,
  hint?: IWorkoutSet | null,
): IWorkoutSetStep[] => {
  if (!isComboSequence(sequence)) {
    return [];
  }
  if (hint?.steps?.length) {
    const aligned = normalizeSetSteps(sequence, hint);
    if (aligned.length > 0) {
      return sequence.map((exerciseId, index) => {
        const existing = aligned[index];
        if (stepHasValue(existing)) {
          return existing;
        }

        return defaultStep(exerciseId, measurementOf(exerciseId), existing);
      });
    }
  }

  return sequence.map((exerciseId, index) => {
    const isLast = index === sequence.length - 1;

    return defaultStep(
      exerciseId,
      measurementOf(exerciseId),
      isLast ? hint : null,
    );
  });
};

export const stepHasValue = (step: IWorkoutSetStep): boolean =>
  step.reps !== null ||
  step.holdSeconds !== null ||
  step.durationSeconds !== null;

/**
 * Editor / live-view helper: if steps are missing on a legacy combo set,
 * show empty lead-ins and the recorded value on the last movement.
 */
export const stepsForEditing = (
  sequence: string[],
  set: IWorkoutSet,
  measurementOf: (exerciseId: string) => ExerciseMeasurement,
): IWorkoutSetStep[] => {
  const normalized = normalizeSetSteps(sequence, set);
  if (normalized.length > 0) {
    return normalized;
  }
  if (!isComboSequence(sequence)) {
    return [];
  }

  return sequence.map((exerciseId, index) => {
    const isLast = index === sequence.length - 1;
    const measurement = measurementOf(exerciseId);
    if (!isLast) {
      return {
        exerciseId,
        reps: null,
        holdSeconds: null,
        durationSeconds: null,
      };
    }
    if (measurement === 'hold') {
      return {
        exerciseId,
        reps: null,
        holdSeconds: set.holdSeconds,
        durationSeconds: null,
      };
    }
    if (measurement === 'distance_time') {
      return {
        exerciseId,
        reps: null,
        holdSeconds: null,
        durationSeconds: set.durationSeconds,
      };
    }

    return {
      exerciseId,
      reps: set.reps,
      holdSeconds: set.holdSeconds,
      durationSeconds: set.durationSeconds,
    };
  });
};

export type ComboStepField = 'reps' | 'holdSeconds' | 'durationSeconds';

export const fieldForMeasurement = (
  measurement: ExerciseMeasurement,
): ComboStepField =>
  measurement === 'hold'
    ? 'holdSeconds'
    : measurement === 'distance_time'
      ? 'durationSeconds'
      : 'reps';

export const adjustStepValue = (
  step: IWorkoutSetStep,
  field: ComboStepField,
  delta: number,
  min = 0,
): IWorkoutSetStep => ({
  ...step,
  [field]: Math.max(min, (step[field] ?? 0) + delta),
});

export const parseStoredSteps = (
  raw: string | null | undefined,
): IWorkoutSetStep[] => {
  if (!raw) {
    return [];
  }
  try {
    return sanitizeSteps(JSON.parse(raw) as unknown);
  } catch {
    return [];
  }
};
