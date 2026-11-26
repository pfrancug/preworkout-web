import type {
  ExerciseMeasurement,
  IExercise,
  IPlanDay,
  IPlanExercise,
  ITrainingPlan,
  ITrainingPlanInput,
  IWorkoutExercise,
  IWorkoutInput,
  IWorkoutSet,
} from '@lib/api';

import { EN_DASH, TIMES } from '@constants/display';
import { randomId } from '@lib/id';

import { formatSetSteps } from '../../shared/workoutSets';

/** Local `YYYY-MM-DD` (avoids UTC shifts of `toISOString`). */
export const toDateKey = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

export const newId = (): string => randomId();

/** Parse a number input; empty / invalid -> null. */
export const parseNumber = (value: string, integer = false): number | null => {
  if (value.trim() === '') {
    return null;
  }
  const n = Number(value.replace(',', '.'));
  if (!Number.isFinite(n) || n < 0) {
    return null;
  }

  return integer ? Math.round(n) : n;
};

export const numberValue = (value: number | null | undefined): string =>
  value === null || value === undefined ? '' : String(value);

export const emptySet = (): IWorkoutSet => ({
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

/** A set prefilled from plan targets (upper bound of the target range). */
export const setFromTarget = (target: IPlanExercise): IWorkoutSet => ({
  ...emptySet(),
  reps: target.targetRepsMax ?? target.targetRepsMin,
  holdSeconds: target.targetHoldMax ?? target.targetHoldMin,
  weightKg: target.targetWeightKg,
  rpe: target.targetRpe,
  restSeconds: target.restSeconds,
});

export const newWorkoutExercise = (exercise: IExercise): IWorkoutExercise => ({
  id: newId(),
  exerciseId: exercise.id,
  planExerciseId: null,
  variant: null,
  notes: '',
  groupId: null,
  sequence: [],
  kind: 'sets',
  sets: [emptySet()],
});

export const emptyWorkout = (date: string): IWorkoutInput => ({
  date,
  title: '',
  categoryId: null,
  calendarEntryId: null,
  planDayId: null,
  durationMin: null,
  rpe: null,
  notes: '',
  exercises: [],
});

/** Draft session from a plan day: one exercise per target, sets prefilled. */
export const workoutFromPlanDay = (
  plan: ITrainingPlan,
  day: IPlanDay,
  date: string,
): IWorkoutInput => ({
  ...emptyWorkout(date),
  title: `${plan.name}: ${day.name}`,
  planDayId: day.id,
  exercises: day.exercises.map((target) => ({
    id: newId(),
    exerciseId: target.exerciseId,
    planExerciseId: target.id,
    variant: target.variant,
    notes: '',
    groupId: null,
    sequence: [],
    kind: 'sets',
    sets: Array.from({ length: Math.max(1, target.targetSets ?? 1) }, () =>
      setFromTarget(target),
    ),
  })),
});

export const emptyPlanExercise = (exercise: IExercise): IPlanExercise => ({
  id: newId(),
  exerciseId: exercise.id,
  variant: null,
  targetSets: 3,
  targetRepsMin: null,
  targetRepsMax: null,
  targetHoldMin: null,
  targetHoldMax: null,
  targetWeightKg: null,
  targetRpe: null,
  restSeconds: null,
  progressionTarget: '',
  notes: '',
});

export const emptyPlanDay = (name: string): IPlanDay => ({
  id: newId(),
  week: null,
  name,
  notes: '',
  exercises: [],
});

const range = (min: number | null, max: number | null): string | null => {
  if (min === null && max === null) {
    return null;
  }
  if (min !== null && max !== null && min !== max) {
    return `${min}${EN_DASH}${max}`;
  }

  return String(min ?? max);
};

/** Compact target text, e.g. "4 x 8-12 s, RPE 8". Units are passed in (i18n). */
export const formatTarget = (
  target: IPlanExercise,
  measurement: ExerciseMeasurement,
  units: { reps: string; seconds: string; kg: string },
): string => {
  const parts: string[] = [];
  const reps = range(target.targetRepsMin, target.targetRepsMax);
  const hold = range(target.targetHoldMin, target.targetHoldMax);
  const amount =
    measurement === 'hold'
      ? hold && `${hold} ${units.seconds}`
      : reps && `${reps} ${units.reps}`;
  if (target.targetSets) {
    parts.push(
      amount
        ? `${target.targetSets} ${TIMES} ${amount}`
        : `${target.targetSets} ${TIMES}`,
    );
  } else if (amount) {
    parts.push(amount);
  }
  if (target.targetWeightKg) {
    parts.push(`+${target.targetWeightKg} ${units.kg}`);
  }
  if (target.targetRpe !== null) {
    parts.push(`RPE ${target.targetRpe}`);
  }

  return parts.join(', ');
};

/** Compact set text, e.g. "8", "12 s", "8 +10 kg". */
export const formatSet = (
  set: IWorkoutSet,
  units: { seconds: string; kg: string; m: string },
): string => {
  const parts: string[] = [];
  const stepped = formatSetSteps(set);
  if (stepped) {
    parts.push(stepped);
  } else if (set.reps !== null) {
    parts.push(String(set.reps));
  }
  if (!stepped && set.holdSeconds !== null) {
    parts.push(`${set.holdSeconds} ${units.seconds}`);
  }
  if (set.distanceM !== null) {
    parts.push(`${set.distanceM} ${units.m}`);
  }
  if (set.weightKg) {
    parts.push(`+${set.weightKg} ${units.kg}`);
  }

  return parts.join(' ');
};

/** Simple case/diacritic-insensitive match over name, aliases, family and muscles. */
export const matchesExercise = (
  exercise: IExercise,
  query: string,
): boolean => {
  const q = query.trim().toLowerCase();
  if (!q) {
    return true;
  }
  const haystack = [
    exercise.name,
    ...exercise.aliases,
    exercise.family ?? '',
    ...exercise.muscles,
    ...exercise.variants,
  ]
    .join(' ')
    .toLowerCase();

  return q.split(/\s+/).every((word) => haystack.includes(word));
};

/** Rank exercises for a query (name / alias prefix first). Local, no API. */
export const rankExerciseIds = (
  exercises: IExercise[],
  query: string,
): string[] => {
  const q = query.trim().toLowerCase();
  if (!q) {
    return exercises.map((e) => e.id);
  }
  const words = q.split(/\s+/);
  const scored: { id: string; score: number; name: string }[] = [];
  for (const exercise of exercises) {
    if (!matchesExercise(exercise, q)) {
      continue;
    }
    const name = exercise.name.toLowerCase();
    const aliases = exercise.aliases.map((a) => a.toLowerCase());
    let score = 5;
    if (name === q || aliases.includes(q)) {
      score = 0;
    } else if (name.startsWith(q) || aliases.some((a) => a.startsWith(q))) {
      score = 1;
    } else if (words.every((word) => name.includes(word))) {
      score = 2;
    } else if (aliases.some((a) => words.every((word) => a.includes(word)))) {
      score = 3;
    }
    scored.push({ id: exercise.id, score, name });
  }
  scored.sort((a, b) => a.score - b.score || a.name.localeCompare(b.name));

  return scored.map((row) => row.id);
};

/** Returns a copy of `items` with item `index` moved by `direction`. */
export const moveItem = <T>(
  items: T[],
  index: number,
  direction: -1 | 1,
): T[] => {
  const target = index + direction;
  if (target < 0 || target >= items.length) {
    return items;
  }
  const next = [...items];
  [next[index], next[target]] = [next[target], next[index]];

  return next;
};

export const emptyPlan = (): ITrainingPlanInput => ({
  name: '',
  goal: '',
  notes: '',
  startDate: null,
  endDate: null,
  weeks: null,
  isActive: false,
  days: [],
});
