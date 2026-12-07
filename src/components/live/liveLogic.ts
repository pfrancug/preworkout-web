import type { ComboStepField } from '../../../shared/workoutSets';
import type { Mood } from './types';
import type { ExerciseMeasurement } from '@lib/api';
import type {
  ILiveExercise,
  ILiveSession,
  ILiveSetTimer,
} from '@lib/live/session';

import { EN_DASH, MIDDLE_DOT } from '@constants/display';
import { setPendingSteps, setTimerElapsed } from '@lib/live/session';

import { isComboSequence } from '../../../shared/workoutSets';

export const range = (min: number | null, max: number | null): string | null =>
  min !== null && max !== null && min !== max
    ? `${min}${EN_DASH}${max}`
    : (max ?? min) !== null
      ? String(max ?? min)
      : null;

/** Hold target for a timed exercise: max target, then min, then pending entry. */
export const holdTargetOf = (
  e: ILiveExercise,
  field: ComboStepField | null,
): number | null =>
  field === 'holdSeconds'
    ? (e.target?.targetHoldMax ??
      e.target?.targetHoldMin ??
      e.pending.holdSeconds ??
      null)
    : null;

/** Whole seconds elapsed on a set timer, at least 1 (for stamping into a set). */
export const elapsedTimerSeconds = (
  timer: ILiveSetTimer,
  now: number,
): number => Math.max(1, Math.round(setTimerElapsed(timer, now)));

/** Stamp elapsed timer seconds onto one combo step of the current exercise and stop the timer. */
export const applyTimedStepSeconds = (
  s: ILiveSession,
  stepIndex: number,
  field: ComboStepField,
  seconds: number,
): ILiveSession => {
  const live = s.exercises[s.current];
  const steps = (live?.pending.steps ?? []).map((step, i) =>
    i === stepIndex ? { ...step, [field]: seconds } : step,
  );

  return setPendingSteps({ ...s, setTimer: null }, s.current, steps);
};

/** The exercise (and set number) the session moves to after the current one. */
export const upNextOf = (
  session: ILiveSession,
  current: ILiveExercise | undefined,
  complete: boolean,
  nextIndex: number | null,
): { e: ILiveExercise; setNo: number } | null => {
  if (!current) {
    return null;
  }
  if (!complete) {
    return { e: current, setNo: current.item.sets.length + 1 };
  }
  if (nextIndex === null) {
    return null;
  }
  const e = session.exercises[nextIndex];

  return { e, setNo: e.item.sets.length + 1 };
};

/** Target text for an exercise: stepped targets, hold/reps range, plus weight. */
export const targetTextOf = (
  e: ILiveExercise,
  measurement: ExerciseMeasurement,
  units: { reps: string; seconds: string },
): string => {
  if (isComboSequence(e.item.sequence) && e.pending.steps?.length) {
    const stepped = e.pending.steps
      .map((step) =>
        step.reps !== null
          ? String(step.reps)
          : step.holdSeconds !== null
            ? `${step.holdSeconds}s`
            : step.durationSeconds !== null
              ? `${step.durationSeconds}s`
              : EN_DASH,
      )
      .join(' / ');
    const w = e.target?.targetWeightKg ?? e.pending.weightKg;

    return w ? `${stepped} ${MIDDLE_DOT} +${w} kg` : stepped;
  }
  const tg = e.target;
  const parts: string[] = [];
  if (measurement === 'hold') {
    const h = tg ? range(tg.targetHoldMin, tg.targetHoldMax) : null;
    const v =
      h ??
      (e.pending.holdSeconds !== null ? String(e.pending.holdSeconds) : null);
    if (v) {
      parts.push(`${v} ${units.seconds}`);
    }
  } else {
    const r = tg ? range(tg.targetRepsMin, tg.targetRepsMax) : null;
    const v = r ?? (e.pending.reps !== null ? String(e.pending.reps) : null);
    if (v) {
      parts.push(`${v} ${units.reps}`);
    }
  }
  const w = tg?.targetWeightKg ?? e.pending.weightKg;
  if (w) {
    parts.push(`+${w} kg`);
  }

  return parts.join(` ${MIDDLE_DOT} `);
};

/** Total reps (combo steps summed) and best weight over an exercise's logged sets. */
export const exerciseTotals = (
  e: ILiveExercise,
): { best: number; reps: number } => {
  const sets = e.item.sets;
  const reps = sets.reduce(
    (n, x) =>
      n +
      (x.steps?.length
        ? x.steps.reduce((sum, step) => sum + (step.reps ?? 0), 0)
        : (x.reps ?? 0)),
    0,
  );
  const best = Math.max(0, ...sets.map((x) => x.weightKg ?? 0));

  return { best, reps };
};

/** Root mood for ambient styling: paused wins, then done, rest, complete, active. */
export const moodOf = (
  paused: boolean,
  finishing: boolean,
  hasRest: boolean,
  complete: boolean,
): Mood =>
  paused
    ? 'paused'
    : finishing
      ? 'done'
      : hasRest
        ? 'rest'
        : complete
          ? 'done'
          : 'active';
