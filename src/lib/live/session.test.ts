import type { ILiveRest, ILiveSession } from './session';
import type {
  IExercise,
  IPlanDay,
  IPlanExercise,
  ITrainingPlan,
} from '@lib/api';

import { describe, expect, test } from 'vitest';

import {
  addExercise,
  adjustRest,
  closeRest,
  countedExerciseId,
  createSession,
  deleteSet,
  elapsedMs,
  finishExercise,
  goTo,
  hasIncompleteSets,
  incompleteExercises,
  liveBlocks,
  logSet,
  moveExercise,
  nextOpenIndex,
  pauseSession,
  removeExercise,
  restRemaining,
  resumeSession,
  setTimerElapsed,
  skipExercise,
  skipIncomplete,
  splitCombo,
  startSetTimer,
  stopSetTimer,
  toWorkoutInput,
  updateExercise,
} from './session';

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
  targetWeightKg: 20,
  targetRpe: 8,
  restSeconds: null,
  progressionTarget: '',
  notes: '',
  ...overrides,
});

const planDay = (exercises: IPlanExercise[]): IPlanDay => ({
  id: 'day1',
  week: null,
  name: 'Push',
  notes: '',
  exercises,
});

const trainingPlan = (day: IPlanDay): ITrainingPlan => ({
  id: 'plan1',
  name: 'Strength plan',
  goal: '',
  notes: '',
  startDate: null,
  endDate: null,
  weeks: null,
  isActive: true,
  days: [day],
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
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

/** Session from a plan day with `count` exercises; the first carries rich targets. */
const sessionWith = (count: number, now = 0): ILiveSession => {
  const targets = Array.from({ length: count }, (_, i) =>
    planExercise({
      id: `pe${i + 1}`,
      exerciseId: `ex${i + 1}`,
      targetSets: i === 0 ? 4 : 2,
      restSeconds: i === 1 ? 45 : null,
    }),
  );
  const day = planDay(targets);

  return createSession({
    date: '2026-12-07',
    now,
    defaultRest: 90,
    plan: trainingPlan(day),
    day,
  });
};

const restOf = (s: ILiveSession): ILiveRest => {
  if (!s.rest) {
    throw new Error('expected an active rest');
  }

  return s.rest;
};

describe('createSession from a plan day', () => {
  test('copies targets: title, planned sets, rest fallback and prefilled pending set', () => {
    const s = sessionWith(2, 10_000);

    expect(s.version).toBe(1);
    expect(s.title).toBe('Strength plan: Push');
    expect(s.planId).toBe('plan1');
    expect(s.planDayId).toBe('day1');
    expect(s.date).toBe('2026-12-07');
    expect(s.startedAt).toBe(10_000);
    expect(s.current).toBe(0);
    expect(s.rest).toBeNull();

    const [first, second] = s.exercises;
    expect(first.plannedSets).toBe(4);
    // No rest on the target -> the session default applies.
    expect(first.restSeconds).toBe(90);
    // Pending set is prefilled from the upper bound of the target ranges.
    expect(first.pending.reps).toBe(12);
    expect(first.pending.weightKg).toBe(20);
    expect(first.pending.rpe).toBe(8);
    expect(first.pending.restSeconds).toBeNull();
    expect(first.item.planExerciseId).toBe('pe1');
    expect(first.item.sets).toEqual([]);

    expect(second.restSeconds).toBe(45);
    expect(second.plannedSets).toBe(2);
    expect(first.item.id).not.toBe(second.item.id);
  });

  test('empty ad-hoc session has no exercises and no plan link', () => {
    const s = createSession({ date: '2026-12-07', now: 5, defaultRest: 90 });

    expect(s.exercises).toEqual([]);
    expect(s.title).toBe('');
    expect(s.planId).toBeNull();
    expect(s.planDayId).toBeNull();
  });
});

describe('clocks (timestamp-derived, pause-safe)', () => {
  test('elapsedMs counts running time, freezes while paused and never goes negative', () => {
    const s = sessionWith(1, 10_000);
    expect(elapsedMs(s, 70_000)).toBe(60_000);
    expect(elapsedMs(s, 5_000)).toBe(0);

    const paused = pauseSession(s, 40_000);
    expect(elapsedMs(paused, 999_999)).toBe(30_000);
    // Pausing twice keeps the first pause instant (same object back).
    expect(pauseSession(paused, 50_000)).toBe(paused);
  });

  test('resumeSession accumulates paused time and leaves a running session untouched', () => {
    const running = sessionWith(1, 10_000);
    expect(resumeSession(running, 20_000)).toBe(running);

    const resumed = resumeSession(pauseSession(running, 40_000), 100_000);
    expect(resumed.pausedAt).toBeNull();
    expect(resumed.pausedMs).toBe(60_000);
    expect(elapsedMs(resumed, 130_000)).toBe(60_000);
  });

  test('restRemaining goes negative over time and survives a pause/resume round-trip', () => {
    const logged = logSet(sessionWith(1), 10_000);
    expect(restRemaining(restOf(logged), 40_000)).toBe(60);
    expect(restRemaining(restOf(logged), 130_000)).toBe(-30);

    const resumed = resumeSession(pauseSession(logged, 40_000), 100_000);
    expect(restRemaining(restOf(resumed), 100_000)).toBe(60);
    expect(restRemaining(restOf(resumed), 110_000)).toBe(50);
  });

  test('setTimerElapsed freezes while paused', () => {
    const started = startSetTimer(sessionWith(1), 10_000, 30);
    expect(started.setTimer).not.toBeNull();
    if (!started.setTimer) {
      throw new Error('expected a set timer');
    }
    expect(setTimerElapsed(started.setTimer, 22_500)).toBe(12.5);
    expect(setTimerElapsed(started.setTimer, 5_000)).toBe(0);
  });
});

describe('logSet / rest', () => {
  test('logs the pending set, copies it to pending and starts the exercise rest', () => {
    const s = logSet(sessionWith(1), 5_000);
    const e = s.exercises[0];

    expect(e.status).toBe('active');
    expect(e.startedAt).toBe(5_000);
    expect(e.item.sets).toHaveLength(1);
    expect(e.item.sets[0].reps).toBe(12);
    expect(e.item.sets[0].restSeconds).toBeNull();
    expect(e.pending.reps).toBe(12);
    expect(e.pending.notes).toBe('');
    expect(restOf(s)).toMatchObject({
      durationSec: 90,
      itemId: e.item.id,
      setIndex: 0,
    });
  });

  test('an exercise with restSeconds 0 starts no rest', () => {
    const day = planDay([planExercise({ restSeconds: 0 })]);
    const s = createSession({
      date: '2026-12-07',
      now: 0,
      defaultRest: 90,
      day,
    });

    expect(logSet(s, 1_000).rest).toBeNull();
  });

  test('closeRest stamps the actual rest onto the set it followed', () => {
    const logged = logSet(sessionWith(1), 10_000);

    const closed = closeRest(logged, 40_000);
    expect(closed.rest).toBeNull();
    expect(closed.exercises[0].item.sets[0].restSeconds).toBe(30);

    // Overtime counts fully; closing "before" the rest started clamps to 0.
    expect(
      closeRest(logged, 130_000).exercises[0].item.sets[0].restSeconds,
    ).toBe(120);
    expect(closeRest(logged, 0).exercises[0].item.sets[0].restSeconds).toBe(0);
    // No rest -> same session back.
    expect(closeRest(closed, 50_000)).toBe(closed);
  });

  test('adjustRest extends the rest; shrinking it to zero closes and stamps it', () => {
    const logged = logSet(sessionWith(1), 10_000);

    const extended = adjustRest(logged, 30, 10_000);
    expect(restOf(extended).durationSec).toBe(120);
    expect(restRemaining(restOf(extended), 40_000)).toBe(90);

    const closed = adjustRest(logged, -100, 40_000);
    expect(closed.rest).toBeNull();
    expect(closed.exercises[0].item.sets[0].restSeconds).toBe(30);
  });

  test('deleteSet shifts or clears the rest that pointed at the deleted set', () => {
    const one = logSet(sessionWith(1), 0);
    const two = logSet(one, 10_000);
    expect(two.exercises[0].item.sets).toHaveLength(2);
    expect(restOf(two).setIndex).toBe(1);

    const shifted = deleteSet(two, 0, 0);
    expect(shifted.exercises[0].item.sets).toHaveLength(1);
    expect(restOf(shifted).setIndex).toBe(0);

    const cleared = deleteSet(two, 0, 1);
    expect(cleared.rest).toBeNull();
  });
});

describe('set timer', () => {
  test('stopSetTimer writes rounded seconds with a 1s floor; no timer is a no-op', () => {
    const s = sessionWith(1);
    expect(stopSetTimer(s, 5_000, 'holdSeconds')).toBe(s);

    const started = startSetTimer(s, 10_000, null);
    expect(
      stopSetTimer(started, 10_400, 'durationSeconds').exercises[0].pending
        .durationSeconds,
    ).toBe(1);
    const stopped = stopSetTimer(started, 22_400, 'durationSeconds');
    expect(stopped.exercises[0].pending.durationSeconds).toBe(12);
    expect(stopped.setTimer).toBeNull();
  });

  test('starting the set timer closes a running rest first', () => {
    const logged = logSet(sessionWith(1), 10_000);
    const started = startSetTimer(logged, 40_000, 30);

    expect(started.rest).toBeNull();
    expect(started.exercises[0].item.sets[0].restSeconds).toBe(30);
  });
});

describe('navigation between exercises', () => {
  test('nextOpenIndex finds the next open exercise, wraps around and can return null', () => {
    let s = sessionWith(3);
    s = updateExercise(s, 1, { status: 'done' });
    expect(nextOpenIndex(s, 0)).toBe(2);

    s = updateExercise(s, 2, { status: 'skipped' });
    // ex0 itself is open but is the `from` index; nothing before it -> null.
    expect(nextOpenIndex(s, 0)).toBeNull();

    s = updateExercise(s, 1, { status: 'pending' });
    s = updateExercise(s, 0, { status: 'done' });
    expect(nextOpenIndex(s, 2)).toBe(1);
  });

  test('finishExercise marks skipped without sets, done with sets, and moves on', () => {
    const s = sessionWith(3);

    const skipped = finishExercise(s, 0, 1_000);
    expect(skipped.exercises[0].status).toBe('skipped');
    expect(skipped.exercises[0].finishedAt).toBe(1_000);
    expect(skipped.current).toBe(1);

    const logged = logSet(s, 500);
    const done = finishExercise(logged, 0, 1_000);
    expect(done.exercises[0].status).toBe('done');
    expect(done.current).toBe(1);
  });

  test('finishing the last open exercise leaves current in place', () => {
    let s = sessionWith(2);
    s = finishExercise(s, 0, 1_000);
    s = finishExercise(s, 1, 2_000);

    expect(s.exercises.map((e) => e.status)).toEqual(['skipped', 'skipped']);
    expect(s.current).toBe(1);
  });

  test('skipExercise only moves current when skipping the current exercise', () => {
    const s = sessionWith(3);

    const other = skipExercise(s, 2);
    expect(other.current).toBe(0);
    expect(other.exercises[2].status).toBe('skipped');

    const current = skipExercise(s, 0);
    expect(current.current).toBe(1);
  });

  test('goTo clamps to the list, clears the set timer and is a no-op on the same index', () => {
    const s = startSetTimer(sessionWith(3), 0, null);
    expect(goTo(s, 0)).toBe(s);

    const moved = goTo(s, 99);
    expect(moved.current).toBe(2);
    expect(moved.setTimer).toBeNull();
  });
});

describe('reordering and removal', () => {
  test('moveExercise swaps, keeps current on the moved exercise and stops at the edges', () => {
    const s = sessionWith(3);
    const moved = moveExercise(s, 0, 1);

    expect(moved.exercises.map((e) => e.item.exerciseId)).toEqual([
      'ex2',
      'ex1',
      'ex3',
    ]);
    expect(moved.current).toBe(1);
    expect(moveExercise(s, 0, -1)).toBe(s);
    expect(moveExercise(s, 2, 1)).toBe(s);
  });

  test('removeExercise fixes current and clears a rest owned by the removed exercise', () => {
    const s = sessionWith(3);
    const atLast = goTo(s, 2);
    expect(removeExercise(atLast, 0).current).toBe(1);
    expect(removeExercise(atLast, 2).current).toBe(1);

    const logged = logSet(s, 1_000);
    const removed = removeExercise(logged, 0);
    expect(removed.rest).toBeNull();
    expect(removed.exercises).toHaveLength(2);
  });
});

describe('incomplete exercises', () => {
  test('hasIncompleteSets respects planned sets and terminal statuses', () => {
    const s = sessionWith(2);
    expect(hasIncompleteSets(s.exercises[0])).toBe(true);

    const day = planDay([planExercise({ targetSets: 1 })]);
    const single = createSession({
      date: '2026-12-07',
      now: 0,
      defaultRest: 90,
      day,
    });
    const logged = logSet(single, 1_000);
    expect(hasIncompleteSets(logged.exercises[0])).toBe(false);

    const done = updateExercise(s, 0, { status: 'done' });
    expect(hasIncompleteSets(done.exercises[0])).toBe(false);
    const skipped = updateExercise(s, 1, { status: 'skipped' });
    expect(incompleteExercises(skipped).map((row) => row.index)).toEqual([0]);
  });

  test('skipIncomplete skips every incomplete exercise', () => {
    const s = skipIncomplete(sessionWith(2));

    expect(s.exercises.map((e) => e.status)).toEqual(['skipped', 'skipped']);
  });
});

describe('adding exercises (phone live queue)', () => {
  test("'end' appends and 'next' inserts after current, inheriting the current rest", () => {
    const s = sessionWith(2);

    const appended = addExercise(s, exercise('ex9'), 'end', 45);
    expect(appended.exercises).toHaveLength(3);
    expect(appended.exercises[2].item.exerciseId).toBe('ex9');
    expect(appended.exercises[2].restSeconds).toBe(90);
    expect(appended.exercises[2].plannedSets).toBe(3);

    const inserted = addExercise(s, exercise('ex9'), 'next', 45);
    expect(inserted.exercises.map((e) => e.item.exerciseId)).toEqual([
      'ex1',
      'ex9',
      'ex2',
    ]);
  });

  test("'superset' groups with the current exercise and copies its planned sets", () => {
    const s = addExercise(sessionWith(2), exercise('ex9'), 'superset', 45);
    const groupId = s.exercises[0].item.groupId;

    expect(groupId).not.toBeNull();
    expect(s.exercises[1].item.exerciseId).toBe('ex9');
    expect(s.exercises[1].item.groupId).toBe(groupId);
    expect(s.exercises[1].plannedSets).toBe(4);
    expect(s.exercises[2].item.groupId).toBeNull();
  });

  test("'combo' extends the sequence, counts the last step and splitCombo undoes it", () => {
    const s = addExercise(sessionWith(1), exercise('ex9'), 'combo', 45);

    expect(s.exercises).toHaveLength(1);
    expect(s.exercises[0].item.sequence).toEqual(['ex1', 'ex9']);
    expect(s.exercises[0].pending.steps).toHaveLength(2);
    expect(countedExerciseId(s.exercises[0])).toBe('ex9');

    const split = splitCombo(s, 0);
    expect(split.exercises.map((e) => e.item.exerciseId)).toEqual([
      'ex1',
      'ex9',
    ]);
    expect(split.exercises[0].item.sequence).toEqual([]);
    expect(countedExerciseId(split.exercises[0])).toBe('ex1');
  });
});

describe('liveBlocks', () => {
  test('standalone exercises are singles; a contiguous group is one block', () => {
    const s = sessionWith(3);
    expect(liveBlocks(s)).toEqual([
      { type: 'single', index: 0 },
      { type: 'single', index: 1 },
      { type: 'single', index: 2 },
    ]);

    const grouped = addExercise(
      sessionWith(3),
      exercise('ex9'),
      'superset',
      45,
    );
    const blocks = liveBlocks(grouped);
    expect(blocks[0]).toEqual({
      type: 'group',
      groupId: grouped.exercises[0].item.groupId,
      indices: [0, 1],
    });
    expect(blocks[1]).toEqual({ type: 'single', index: 2 });
    expect(blocks[2]).toEqual({ type: 'single', index: 3 });
  });
});

describe('toWorkoutInput', () => {
  test('drops set-less exercises, trims text, floors duration and stamps the open rest', () => {
    const logged = logSet(sessionWith(2), 10_000);
    const input = toWorkoutInput(
      { ...logged, title: '  Push day  ', notes: '  felt strong  ' },
      40_000,
    );

    expect(input.title).toBe('Push day');
    expect(input.notes).toBe('felt strong');
    expect(input.planDayId).toBe('day1');
    expect(input.durationMin).toBe(1);
    expect(input.exercises).toHaveLength(1);
    expect(input.exercises[0].exerciseId).toBe('ex1');
    expect(input.exercises[0].sets[0].restSeconds).toBe(30);
  });

  test('durationMin is at least 1 even for an instant workout', () => {
    const input = toWorkoutInput(sessionWith(1, 1_000), 1_000);

    expect(input.durationMin).toBe(1);
    expect(input.exercises).toEqual([]);
  });
});
