import type { IWorkoutSet } from './training.ts';

import { describe, expect, test } from 'vitest';

import {
  adjustStepValue,
  applyStepsToSet,
  defaultComboSteps,
  fieldForMeasurement,
  formatSetSteps,
  isComboSequence,
  normalizeSetSteps,
  parseStoredSteps,
  sanitizeSteps,
  stepHasValue,
} from './workoutSets.ts';

const set = (overrides: Partial<IWorkoutSet> = {}): IWorkoutSet => ({
  isWarmup: false,
  reps: 5,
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
  ...overrides,
});

const measurementOf = (exerciseId: string) =>
  exerciseId === 'hold-ex'
    ? ('hold' as const)
    : exerciseId === 'run-ex'
      ? ('distance_time' as const)
      : ('reps' as const);

describe('sanitizeSteps / parseStoredSteps', () => {
  test('drops malformed entries and strips unknown extras', () => {
    expect(
      sanitizeSteps([
        {
          exerciseId: 'ex1',
          reps: 3,
          holdSeconds: null,
          durationSeconds: null,
          bogus: 'x',
        },
        { exerciseId: '', reps: 1 },
        { reps: 2 },
        'nope',
        null,
      ]),
    ).toEqual([
      { exerciseId: 'ex1', reps: 3, holdSeconds: null, durationSeconds: null },
    ]);
  });

  test('non-array and broken JSON both yield an empty list', () => {
    expect(sanitizeSteps('nope')).toEqual([]);
    expect(parseStoredSteps(null)).toEqual([]);
    expect(parseStoredSteps('')).toEqual([]);
    expect(parseStoredSteps('{broken')).toEqual([]);
    expect(
      parseStoredSteps(
        '[{"exerciseId":"ex1","reps":2,"holdSeconds":null,"durationSeconds":null}]',
      ),
    ).toEqual([
      { exerciseId: 'ex1', reps: 2, holdSeconds: null, durationSeconds: null },
    ]);
  });
});

describe('normalizeSetSteps / applyStepsToSet', () => {
  const sequence = ['ex1', 'ex2'];

  test('a single-exercise sequence is never a combo', () => {
    expect(isComboSequence([])).toBe(false);
    expect(isComboSequence(['ex1'])).toBe(false);
    expect(isComboSequence(sequence)).toBe(true);
    expect(
      normalizeSetSteps(
        ['ex1'],
        set({
          steps: [
            {
              exerciseId: 'ex1',
              reps: 3,
              holdSeconds: null,
              durationSeconds: null,
            },
          ],
        }),
      ),
    ).toEqual([]);
  });

  test('aligns steps by exercise id when the stored order differs', () => {
    const steps = normalizeSetSteps(
      sequence,
      set({
        steps: [
          {
            exerciseId: 'ex2',
            reps: 7,
            holdSeconds: null,
            durationSeconds: null,
          },
          {
            exerciseId: 'ex1',
            reps: 3,
            holdSeconds: null,
            durationSeconds: null,
          },
        ],
      }),
    );

    expect(steps).toEqual([
      { exerciseId: 'ex1', reps: 3, holdSeconds: null, durationSeconds: null },
      { exerciseId: 'ex2', reps: 7, holdSeconds: null, durationSeconds: null },
    ]);
  });

  test('applyStepsToSet copies the last step onto the top-level fields', () => {
    const applied = applyStepsToSet(
      set({
        reps: 99,
        steps: [
          {
            exerciseId: 'ex1',
            reps: 3,
            holdSeconds: null,
            durationSeconds: null,
          },
          {
            exerciseId: 'ex2',
            reps: null,
            holdSeconds: 20,
            durationSeconds: null,
          },
        ],
      }),
      sequence,
    );

    expect(applied.reps).toBeNull();
    expect(applied.holdSeconds).toBe(20);
    expect(applied.steps).toHaveLength(2);
  });

  test('without steps the top-level values survive and steps sanitize to []', () => {
    const applied = applyStepsToSet(set({ reps: 8 }), sequence);

    expect(applied.reps).toBe(8);
    expect(applied.steps).toEqual([]);
  });
});

describe('defaultComboSteps', () => {
  test('defaults each step by measurement and only the last inherits the hint', () => {
    const steps = defaultComboSteps(
      ['ex1', 'hold-ex', 'run-ex'],
      measurementOf,
      set({ reps: 9, holdSeconds: 4, durationSeconds: 33 }),
    );

    expect(steps).toEqual([
      { exerciseId: 'ex1', reps: 1, holdSeconds: null, durationSeconds: null },
      {
        exerciseId: 'hold-ex',
        reps: null,
        holdSeconds: 1,
        durationSeconds: null,
      },
      {
        exerciseId: 'run-ex',
        reps: null,
        holdSeconds: null,
        durationSeconds: 33,
      },
    ]);
  });

  test('keeps existing step values and fills only the empty ones', () => {
    const steps = defaultComboSteps(
      ['ex1', 'ex2'],
      measurementOf,
      set({
        steps: [
          {
            exerciseId: 'ex1',
            reps: 6,
            holdSeconds: null,
            durationSeconds: null,
          },
          {
            exerciseId: 'ex2',
            reps: null,
            holdSeconds: null,
            durationSeconds: null,
          },
        ],
      }),
    );

    expect(steps[0].reps).toBe(6);
    expect(steps[1].reps).toBe(1);
  });

  test('non-combo sequences get no steps', () => {
    expect(defaultComboSteps(['ex1'], measurementOf)).toEqual([]);
  });
});

describe('formatting and step helpers', () => {
  test('formatSetSteps joins step values and returns null without steps', () => {
    expect(formatSetSteps(set())).toBeNull();
    expect(
      formatSetSteps(
        set({
          steps: [
            {
              exerciseId: 'ex1',
              reps: 3,
              holdSeconds: null,
              durationSeconds: null,
            },
            {
              exerciseId: 'ex2',
              reps: null,
              holdSeconds: 20,
              durationSeconds: null,
            },
            {
              exerciseId: 'ex3',
              reps: null,
              holdSeconds: null,
              durationSeconds: null,
            },
          ],
        }),
      ),
    ).toBe('3 / 20s / –');
  });

  test('fieldForMeasurement, adjustStepValue (floored) and stepHasValue', () => {
    expect(fieldForMeasurement('reps')).toBe('reps');
    expect(fieldForMeasurement('hold')).toBe('holdSeconds');
    expect(fieldForMeasurement('distance_time')).toBe('durationSeconds');

    const step = {
      exerciseId: 'ex1',
      reps: 1,
      holdSeconds: null,
      durationSeconds: null,
    };
    expect(adjustStepValue(step, 'reps', 2).reps).toBe(3);
    expect(adjustStepValue(step, 'reps', -5).reps).toBe(0);
    expect(adjustStepValue(step, 'holdSeconds', 5).holdSeconds).toBe(5);

    expect(stepHasValue(step)).toBe(true);
    expect(stepHasValue({ ...step, reps: null })).toBe(false);
  });
});
