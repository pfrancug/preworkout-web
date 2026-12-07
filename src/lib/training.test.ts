import type { IExercise, IPlanExercise, ITrainingPlan } from '@lib/api';

import { EN_DASH, TIMES } from '@constants/display';
import { describe, expect, test } from 'vitest';

import {
  formatSet,
  formatTarget,
  matchesExercise,
  moveItem,
  numberValue,
  parseNumber,
  rankExerciseIds,
  setFromTarget,
  workoutFromPlanDay,
} from './training';

const planExercise = (
  overrides: Partial<IPlanExercise> = {},
): IPlanExercise => ({
  id: 'pe1',
  exerciseId: 'ex1',
  variant: null,
  targetSets: 4,
  targetRepsMin: 8,
  targetRepsMax: 12,
  targetHoldMin: null,
  targetHoldMax: null,
  targetWeightKg: null,
  targetRpe: null,
  restSeconds: null,
  progressionTarget: '',
  notes: '',
  ...overrides,
});

const exercise = (
  id: string,
  overrides: Partial<IExercise> = {},
): IExercise => ({
  id,
  name: `Exercise ${id}`,
  modality: 'calisthenics',
  category: 'push',
  muscles: [],
  musclesPrimary: [],
  equipment: [],
  family: null,
  difficulty: null,
  measurement: 'reps',
  description: '',
  variants: [],
  prevExerciseId: null,
  nextExerciseId: null,
  archived: false,
  aliases: [],
  source: 'test',
  sourceLicense: null,
  sourceUrl: null,
  links: [],
  isCustom: false,
  updatedAt: '2026-01-01T00:00:00.000Z',
  deletedAt: null,
  ...overrides,
});

describe('parseNumber / numberValue (phone numeric inputs)', () => {
  test('empty, invalid and negative input become null', () => {
    expect(parseNumber('')).toBeNull();
    expect(parseNumber('   ')).toBeNull();
    expect(parseNumber('abc')).toBeNull();
    expect(parseNumber('-2')).toBeNull();
    expect(parseNumber('Infinity')).toBeNull();
  });

  test('accepts comma decimals and rounds only in integer mode', () => {
    expect(parseNumber('1,5')).toBe(1.5);
    expect(parseNumber('2.6')).toBe(2.6);
    expect(parseNumber('2.6', true)).toBe(3);
    expect(parseNumber('0')).toBe(0);
  });

  test('numberValue renders nullish as empty and zero as "0"', () => {
    expect(numberValue(null)).toBe('');
    expect(numberValue(undefined)).toBe('');
    expect(numberValue(0)).toBe('0');
    expect(numberValue(2.5)).toBe('2.5');
  });
});

describe('setFromTarget (day-plan -> workout prefill)', () => {
  test('uses the upper bound of each range and falls back to the lower bound', () => {
    const set = setFromTarget(
      planExercise({
        targetRepsMin: 8,
        targetRepsMax: 12,
        targetHoldMin: 20,
        targetHoldMax: 30,
        targetWeightKg: 10,
        targetRpe: 9,
        restSeconds: 60,
      }),
    );

    expect(set.reps).toBe(12);
    expect(set.holdSeconds).toBe(30);
    expect(set.weightKg).toBe(10);
    expect(set.rpe).toBe(9);
    expect(set.restSeconds).toBe(60);
  });

  test('falls back to the min when max is null and stays null when both are null', () => {
    const fromMin = setFromTarget(
      planExercise({
        targetRepsMax: null,
        targetHoldMin: 20,
        targetHoldMax: null,
      }),
    );
    expect(fromMin.reps).toBe(8);
    expect(fromMin.holdSeconds).toBe(20);

    const empty = setFromTarget(
      planExercise({ targetRepsMin: null, targetRepsMax: null }),
    );
    expect(empty.reps).toBeNull();
    expect(empty.holdSeconds).toBeNull();
  });
});

describe('workoutFromPlanDay', () => {
  test('builds one prefilled exercise per target with at least one set', () => {
    const plan = {
      id: 'plan1',
      name: 'Strength plan',
      goal: '',
      notes: '',
      startDate: null,
      endDate: null,
      weeks: null,
      isActive: true,
      days: [],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    } satisfies ITrainingPlan;
    const day = {
      id: 'day1',
      week: 1,
      name: 'Push',
      notes: '',
      exercises: [
        planExercise({ id: 'pe1', exerciseId: 'ex1', targetSets: 3 }),
        planExercise({
          id: 'pe2',
          exerciseId: 'ex2',
          targetSets: null,
          variant: 'wide grip',
        }),
        planExercise({ id: 'pe3', exerciseId: 'ex3', targetSets: 0 }),
      ],
    };

    const workout = workoutFromPlanDay(plan, day, '2026-12-07');

    expect(workout.title).toBe('Strength plan: Push');
    expect(workout.planDayId).toBe('day1');
    expect(workout.date).toBe('2026-12-07');
    expect(workout.exercises.map((e) => e.sets.length)).toEqual([3, 1, 1]);
    expect(workout.exercises.map((e) => e.planExerciseId)).toEqual([
      'pe1',
      'pe2',
      'pe3',
    ]);
    expect(workout.exercises[1].variant).toBe('wide grip');
    // Each set is its own object, prefilled from the target.
    expect(workout.exercises[0].sets[0]).not.toBe(workout.exercises[0].sets[1]);
    expect(workout.exercises[0].sets[0].reps).toBe(12);
  });
});

describe('formatTarget / formatSet', () => {
  const units = { reps: 'reps', seconds: 's', kg: 'kg' };

  test('formats sets x rep range plus weight and RPE', () => {
    expect(
      formatTarget(
        planExercise({ targetWeightKg: 10, targetRpe: 8 }),
        'reps',
        units,
      ),
    ).toBe(`4 ${TIMES} 8${EN_DASH}12 reps, +10 kg, RPE 8`);
  });

  test('hold measurements use the hold range; equal bounds collapse; empty stays empty', () => {
    expect(
      formatTarget(
        planExercise({ targetHoldMin: 20, targetHoldMax: 20 }),
        'hold',
        units,
      ),
    ).toBe(`4 ${TIMES} 20 s`);
    expect(
      formatTarget(
        planExercise({
          targetSets: null,
          targetRepsMin: null,
          targetRepsMax: null,
        }),
        'reps',
        units,
      ),
    ).toBe('');
  });

  test('formatSet renders reps, hold, distance and weight; stepped sets delegate', () => {
    const base = setFromTarget(planExercise());
    expect(
      formatSet({ ...base, reps: 8 }, { seconds: 's', kg: 'kg', m: 'm' }),
    ).toBe('8');
    expect(
      formatSet(
        { ...base, reps: null, holdSeconds: 30, weightKg: 5 },
        { seconds: 's', kg: 'kg', m: 'm' },
      ),
    ).toBe('30 s +5 kg');
    expect(
      formatSet(
        { ...base, reps: null, distanceM: 400 },
        { seconds: 's', kg: 'kg', m: 'm' },
      ),
    ).toBe('400 m');
  });
});

describe('exercise search (local, no API)', () => {
  const pushUp = exercise('ex1', {
    name: 'Push-Up',
    aliases: ['pompka'],
    family: 'Push',
    muscles: ['chest'],
    variants: ['wide'],
  });
  const pullUp = exercise('ex2', { name: 'Pull-Up', muscles: ['back'] });

  test('matchesExercise is case-insensitive, multiword and covers aliases/family/muscles', () => {
    expect(matchesExercise(pushUp, '')).toBe(true);
    expect(matchesExercise(pushUp, 'PUSH')).toBe(true);
    expect(matchesExercise(pushUp, 'pompka chest')).toBe(true);
    expect(matchesExercise(pushUp, 'wide push')).toBe(true);
    expect(matchesExercise(pushUp, 'push squat')).toBe(false);
    expect(matchesExercise(pullUp, 'push')).toBe(false);
  });

  test('rankExerciseIds puts exact/name-prefix matches first and keeps order for empty query', () => {
    const library = [pullUp, pushUp];
    expect(rankExerciseIds(library, '')).toEqual(['ex2', 'ex1']);
    expect(rankExerciseIds(library, 'push-up')).toEqual(['ex1']);
    expect(rankExerciseIds(library, 'pus')).toEqual(['ex1']);
    expect(rankExerciseIds(library, 'pompka')).toEqual(['ex1']);
    expect(rankExerciseIds(library, 'nonexistent')).toEqual([]);
  });
});

describe('moveItem', () => {
  test('swaps neighbours and returns the same array out of bounds', () => {
    const items = ['a', 'b', 'c'];
    expect(moveItem(items, 0, 1)).toEqual(['b', 'a', 'c']);
    expect(moveItem(items, 2, -1)).toEqual(['a', 'c', 'b']);
    expect(moveItem(items, 0, -1)).toBe(items);
    expect(moveItem(items, 2, 1)).toBe(items);
    expect(items).toEqual(['a', 'b', 'c']);
  });
});
