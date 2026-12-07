import type {
  ExerciseMeasurement,
  IExercise,
  IPlanDay,
  IPlanExercise,
  ITrainingPlan,
  IWorkout,
  IWorkoutExercise,
  IWorkoutInput,
  IWorkoutSet,
  IWorkoutSetStep,
} from '@lib/api';

import { emptySet, newId, setFromTarget } from '@lib/training';

import {
  applyStepsToSet,
  defaultComboSteps,
  isComboSequence,
} from '../../../shared/workoutSets';

/**
 * Live workout ("Prowadź trening"): one active session per person, kept in
 * localStorage only — never in the server drafts table (kind `workout`,
 * key `live-session` is a localStorage key, not a synced draft).
 * Every timer is stored as timestamps (epoch ms), never as a running counter,
 * so a reload, HMR or a sleeping phone does not lose or skew time.
 */

export const LIVE_DRAFT_KEY = 'live-session';
/** Rest between sets when neither the plan nor the exercise sets one. */
export const DEFAULT_REST_SECONDS = 90;
export const REST_STEP_SECONDS = 15;

export type LiveExerciseStatus = 'pending' | 'active' | 'done' | 'skipped';

export interface ILiveExercise {
  /** The workout row being logged; `item.sets` = logged sets. */
  item: IWorkoutExercise;
  /** Plan target (copy), shown while logging. */
  target: IPlanExercise | null;
  plannedSets: number;
  restSeconds: number;
  status: LiveExerciseStatus;
  startedAt: number | null;
  finishedAt: number | null;
  /** Entry values for the next set (kept across reloads). */
  pending: IWorkoutSet;
}

export interface ILiveRest {
  startedAt: number;
  durationSec: number;
  /** Seconds left when the session was paused (null = running). */
  pausedRemaining: number | null;
  /** Set the rest follows: its `restSeconds` gets the actual rest. */
  itemId: string;
  setIndex: number;
  alerted: boolean;
}

export interface ILiveSetTimer {
  startedAt: number;
  /** Seconds counted when the session was paused (null = running). */
  pausedElapsed: number | null;
  targetSec: number | null;
  alerted: boolean;
}

export interface ILiveSession {
  version: 1;
  id: string;
  date: string;
  title: string;
  planId: string | null;
  planDayId: string | null;
  startedAt: number;
  pausedAt: number | null;
  pausedMs: number;
  exercises: ILiveExercise[];
  current: number;
  rest: ILiveRest | null;
  setTimer: ILiveSetTimer | null;
  notes: string;
  rpe: number | null;
}

export type AddMode = 'end' | 'next' | 'superset' | 'combo';

const clampIndex = (s: ILiveSession, i: number) =>
  Math.max(0, Math.min(i, s.exercises.length - 1));

const pendingFrom = (target: IPlanExercise | null): IWorkoutSet =>
  target ? { ...setFromTarget(target), restSeconds: null } : emptySet();

const liveExercise = (
  item: IWorkoutExercise,
  target: IPlanExercise | null,
  defaultRest: number,
): ILiveExercise => ({
  item: { ...item, sets: [] },
  target,
  plannedSets: Math.max(1, target?.targetSets ?? 3),
  restSeconds: target?.restSeconds ?? defaultRest,
  status: 'pending',
  startedAt: null,
  finishedAt: null,
  pending: pendingFrom(target),
});

/** New session: from a plan day (exercises + targets) or empty (ad hoc). */
export const createSession = (args: {
  date: string;
  now: number;
  defaultRest: number;
  plan?: ITrainingPlan | null;
  day?: IPlanDay | null;
}): ILiveSession => {
  const { plan, day } = args;

  return {
    version: 1,
    id: newId(),
    date: args.date,
    title: plan && day ? `${plan.name}: ${day.name}` : '',
    planId: plan?.id ?? null,
    planDayId: day?.id ?? null,
    startedAt: args.now,
    pausedAt: null,
    pausedMs: 0,
    exercises: (day?.exercises ?? []).map((target) =>
      liveExercise(
        {
          id: newId(),
          exerciseId: target.exerciseId,
          planExerciseId: target.id,
          variant: target.variant,
          notes: '',
          groupId: null,
          sequence: [],
          kind: 'sets',
          sets: [],
        },
        target,
        args.defaultRest,
      ),
    ),
    current: 0,
    rest: null,
    setTimer: null,
    notes: '',
    rpe: null,
  };
};

// Clocks (all derived from timestamps)

export const elapsedMs = (s: ILiveSession, now: number): number =>
  Math.max(0, (s.pausedAt ?? now) - s.startedAt - s.pausedMs);

/** Seconds left (negative = over time). */
export const restRemaining = (rest: ILiveRest, now: number): number =>
  rest.pausedRemaining ?? rest.durationSec - (now - rest.startedAt) / 1000;

export const setTimerElapsed = (timer: ILiveSetTimer, now: number): number =>
  timer.pausedElapsed ?? Math.max(0, (now - timer.startedAt) / 1000);

export const pauseSession = (s: ILiveSession, now: number): ILiveSession =>
  s.pausedAt !== null
    ? s
    : {
        ...s,
        pausedAt: now,
        rest: s.rest && {
          ...s.rest,
          pausedRemaining: restRemaining(s.rest, now),
        },
        setTimer: s.setTimer && {
          ...s.setTimer,
          pausedElapsed: setTimerElapsed(s.setTimer, now),
        },
      };

export const resumeSession = (s: ILiveSession, now: number): ILiveSession => {
  if (s.pausedAt === null) {
    return s;
  }
  const { rest, setTimer } = s;

  return {
    ...s,
    pausedAt: null,
    pausedMs: s.pausedMs + (now - s.pausedAt),
    rest: rest && {
      ...rest,
      startedAt: now - (rest.durationSec - (rest.pausedRemaining ?? 0)) * 1000,
      pausedRemaining: null,
    },
    setTimer: setTimer && {
      ...setTimer,
      startedAt: now - (setTimer.pausedElapsed ?? 0) * 1000,
      pausedElapsed: null,
    },
  };
};

// Exercises

const patchExercise = (
  s: ILiveSession,
  index: number,
  fn: (e: ILiveExercise) => ILiveExercise,
): ILiveSession => ({
  ...s,
  exercises: s.exercises.map((e, i) => (i === index ? fn(e) : e)),
});

export const updateExercise = (
  s: ILiveSession,
  index: number,
  values: Partial<ILiveExercise>,
): ILiveSession => patchExercise(s, index, (e) => ({ ...e, ...values }));

export const setPending = (
  s: ILiveSession,
  index: number,
  pending: IWorkoutSet,
): ILiveSession => updateExercise(s, index, { pending });

type MeasurementOf = (exerciseId: string) => ExerciseMeasurement;

/** Keep pending.steps aligned with the combo sequence (identity if already ok). */
export const ensureComboPending = (
  s: ILiveSession,
  measurementOf: MeasurementOf,
): ILiveSession => {
  let changed = false;
  const exercises = s.exercises.map((e) => {
    if (!isComboSequence(e.item.sequence)) {
      if (!e.pending.steps?.length) {
        return e;
      }
      changed = true;

      return { ...e, pending: { ...e.pending, steps: [] } };
    }
    const aligned =
      e.pending.steps?.length === e.item.sequence.length &&
      e.pending.steps.every(
        (step, i) => step.exerciseId === e.item.sequence[i],
      );
    const steps = aligned
      ? e.pending.steps
      : defaultComboSteps(
          e.item.sequence,
          measurementOf,
          e.item.sets.at(-1) ?? e.pending,
        );
    const pending = applyStepsToSet({ ...e.pending, steps }, e.item.sequence);
    if (
      JSON.stringify(pending.steps) === JSON.stringify(e.pending.steps) &&
      pending.reps === e.pending.reps &&
      pending.holdSeconds === e.pending.holdSeconds &&
      pending.durationSeconds === e.pending.durationSeconds
    ) {
      return e;
    }
    changed = true;

    return { ...e, pending };
  });

  return changed ? { ...s, exercises } : s;
};

export const setPendingSteps = (
  s: ILiveSession,
  index: number,
  steps: IWorkoutSetStep[],
): ILiveSession => {
  const e = s.exercises[index];
  if (!e) {
    return s;
  }

  return setPending(
    s,
    index,
    applyStepsToSet({ ...e.pending, steps }, e.item.sequence),
  );
};

/** Measurement of what is counted: the last step of a combo. */
export const countedExerciseId = (e: ILiveExercise): string =>
  e.item.sequence.length > 1
    ? e.item.sequence[e.item.sequence.length - 1]
    : e.item.exerciseId;

const isOpen = (e: ILiveExercise) =>
  e.status === 'pending' || e.status === 'active';

/** Next exercise still to do after `from` (wraps to earlier skipped-over ones). */
export const nextOpenIndex = (s: ILiveSession, from: number): number | null => {
  for (let i = from + 1; i < s.exercises.length; i++) {
    if (isOpen(s.exercises[i])) {
      return i;
    }
  }
  for (let i = 0; i < from; i++) {
    if (isOpen(s.exercises[i])) {
      return i;
    }
  }

  return null;
};

export const startExercise = (
  s: ILiveSession,
  index: number,
  now: number,
): ILiveSession => ({
  ...patchExercise(s, index, (e) => ({
    ...e,
    status: 'active',
    startedAt: e.startedAt ?? now,
    finishedAt: null,
  })),
  current: index,
  setTimer: index === s.current ? s.setTimer : null,
});

export const goTo = (s: ILiveSession, index: number): ILiveSession =>
  index === s.current
    ? s
    : { ...s, current: clampIndex(s, index), setTimer: null };

export const finishExercise = (
  s: ILiveSession,
  index: number,
  now: number,
): ILiveSession => {
  const next = patchExercise(s, index, (e) => ({
    ...e,
    status: e.item.sets.length > 0 ? 'done' : 'skipped',
    finishedAt: now,
  }));
  const target = nextOpenIndex(next, index);

  return target === null ? { ...next, setTimer: null } : goTo(next, target);
};

export const skipExercise = (s: ILiveSession, index: number): ILiveSession => {
  const next = updateExercise(s, index, { status: 'skipped' });
  const target = index === s.current ? nextOpenIndex(next, index) : null;

  return target === null ? next : goTo(next, target);
};

export const reopenExercise = (s: ILiveSession, index: number): ILiveSession =>
  updateExercise(s, index, {
    status: s.exercises[index].item.sets.length > 0 ? 'active' : 'pending',
    finishedAt: null,
  });

export const moveExercise = (
  s: ILiveSession,
  index: number,
  dir: -1 | 1,
): ILiveSession => {
  const to = index + dir;
  if (to < 0 || to >= s.exercises.length) {
    return s;
  }
  const exercises = [...s.exercises];
  [exercises[index], exercises[to]] = [exercises[to], exercises[index]];
  const current =
    s.current === index ? to : s.current === to ? index : s.current;

  return normalizeGroupContiguity({ ...s, exercises, current });
};

export const removeExercise = (
  s: ILiveSession,
  index: number,
): ILiveSession => {
  const removed = s.exercises[index];
  const exercises = s.exercises.filter((_, i) => i !== index);
  const current =
    index < s.current
      ? s.current - 1
      : Math.min(s.current, exercises.length - 1);

  return {
    ...s,
    exercises,
    current: Math.max(0, current),
    rest: s.rest?.itemId === removed?.item.id ? null : s.rest,
    setTimer: index === s.current ? null : s.setTimer,
  };
};

/**
 * Adds a library exercise: at the end, right after the current one, in a
 * superset with the current one (same group, no rest in between) or as the
 * next step of the current combo (one set = the whole chain).
 */
export const addExercise = (
  s: ILiveSession,
  exercise: IExercise,
  mode: AddMode,
  defaultRest: number,
  targetGroupId?: string | null,
  measurementOf?: MeasurementOf,
): ILiveSession => {
  const current = s.exercises[s.current];
  const measure: MeasurementOf =
    measurementOf ??
    ((id) => (id === exercise.id ? exercise.measurement : 'reps'));
  if (mode === 'combo' && current && !targetGroupId) {
    const sequence =
      current.item.sequence.length > 1
        ? [...current.item.sequence, exercise.id]
        : [current.item.exerciseId, exercise.id];
    const steps = defaultComboSteps(sequence, measure, current.pending);

    return updateExercise(s, s.current, {
      item: { ...current.item, sequence },
      pending: applyStepsToSet({ ...current.pending, steps }, sequence),
    });
  }
  const fresh = liveExercise(
    {
      id: newId(),
      exerciseId: exercise.id,
      planExerciseId: null,
      variant: null,
      notes: '',
      groupId: null,
      sequence: [],
      kind: 'sets',
      sets: [],
    },
    null,
    current?.restSeconds ?? defaultRest,
  );
  const intoGroup =
    targetGroupId ??
    (mode === 'superset' && current ? (current.item.groupId ?? newId()) : null);
  if (intoGroup) {
    const members = allGroupIndices(s, intoGroup);
    const last =
      members.length > 0
        ? members[members.length - 1]
        : current
          ? s.current
          : s.exercises.length - 1;
    const ref = s.exercises[members[0] ?? (current ? s.current : last)];
    const added: ILiveExercise = {
      ...fresh,
      plannedSets: ref?.plannedSets ?? fresh.plannedSets,
      restSeconds: ref?.restSeconds ?? fresh.restSeconds,
      item: { ...fresh.item, groupId: intoGroup },
    };
    const exercises = [...s.exercises];
    const insertAt = Math.max(-1, last) + 1;
    exercises.splice(insertAt, 0, added);
    if (current && !current.item.groupId && intoGroup && !targetGroupId) {
      const currentIndex = exercises.findIndex(
        (e) => e.item.id === current.item.id,
      );
      if (currentIndex >= 0) {
        exercises[currentIndex] = {
          ...exercises[currentIndex],
          item: { ...exercises[currentIndex].item, groupId: intoGroup },
        };
      }
    }

    return { ...s, exercises };
  }
  if (!current || mode === 'end') {
    return { ...s, exercises: [...s.exercises, fresh] };
  }
  const exercises = [...s.exercises];
  exercises.splice(s.current + 1, 0, fresh);

  return { ...s, exercises };
};

const allGroupIndices = (s: ILiveSession, groupId: string): number[] =>
  s.exercises
    .map((e, i) => (e.item.groupId === groupId ? i : -1))
    .filter((i) => i >= 0);

const collapseSingletons = (s: ILiveSession): ILiveSession => {
  const counts = new Map<string, number>();
  for (const e of s.exercises) {
    if (e.item.groupId) {
      counts.set(e.item.groupId, (counts.get(e.item.groupId) ?? 0) + 1);
    }
  }
  let changed = false;
  const exercises = s.exercises.map((e) => {
    const groupId = e.item.groupId;
    if (!groupId || (counts.get(groupId) ?? 0) > 1) {
      return e;
    }
    changed = true;

    return { ...e, item: { ...e.item, groupId: null } };
  });

  return changed ? { ...s, exercises } : s;
};

/** Members that are no longer in a contiguous block leave the group. Sets stay put. */
const normalizeGroupContiguity = (s: ILiveSession): ILiveSession => {
  const ids = [
    ...new Set(
      s.exercises
        .map((e) => e.item.groupId)
        .filter((groupId): groupId is string => !!groupId),
    ),
  ];
  let next = s;
  for (const groupId of ids) {
    const indices = allGroupIndices(next, groupId);
    if (indices.length <= 1) {
      continue;
    }
    let bestStart = 0;
    let bestLen = 1;
    let runStart = 0;
    for (let k = 1; k <= indices.length; k++) {
      if (k === indices.length || indices[k] !== indices[k - 1] + 1) {
        const len = k - runStart;
        if (len > bestLen) {
          bestLen = len;
          bestStart = runStart;
        }
        runStart = k;
      }
    }
    const keep = new Set(indices.slice(bestStart, bestStart + bestLen));
    if (keep.size === indices.length) {
      continue;
    }
    next = {
      ...next,
      exercises: next.exercises.map((e, i) =>
        e.item.groupId === groupId && !keep.has(i)
          ? { ...e, item: { ...e.item, groupId: null } }
          : e,
      ),
    };
  }

  return collapseSingletons(next);
};

/** Leaves the superset (the exercise keeps its sets; leftover singles dissolve). */
export const ungroupExercise = (
  s: ILiveSession,
  index: number,
): ILiveSession => {
  const e = s.exercises[index];
  if (!e?.item.groupId) {
    return s;
  }

  return collapseSingletons(
    updateExercise(s, index, { item: { ...e.item, groupId: null } }),
  );
};

/** Splits a whole superset; each exercise keeps its own logged sets. */
export const splitGroup = (s: ILiveSession, groupId: string): ILiveSession => ({
  ...s,
  exercises: s.exercises.map((e) =>
    e.item.groupId === groupId
      ? { ...e, item: { ...e.item, groupId: null } }
      : e,
  ),
});

/** Turns a combo back into separate exercises. Logged sets stay on the first step. */
export const splitCombo = (s: ILiveSession, index: number): ILiveSession => {
  const e = s.exercises[index];
  if (!e || e.item.sequence.length <= 1) {
    return s;
  }
  const [first, ...rest] = e.item.sequence;
  const extras = rest.map((exerciseId) =>
    liveExercise(
      {
        id: newId(),
        exerciseId,
        planExerciseId: null,
        variant: null,
        notes: '',
        groupId: e.item.groupId,
        sequence: [],
        kind: 'sets',
        sets: [],
      },
      null,
      e.restSeconds,
    ),
  );
  const head: ILiveExercise = {
    ...e,
    item: { ...e.item, exerciseId: first, sequence: [] },
  };
  const exercises = [...s.exercises];
  exercises.splice(index, 1, head, ...extras);

  return collapseSingletons({ ...s, exercises });
};

export type LiveBlock =
  | { type: 'group'; groupId: string; indices: number[] }
  | { type: 'single'; index: number };

/** Visual grouping for the queue: contiguous supersets vs standalone rows. */
export const liveBlocks = (s: ILiveSession): LiveBlock[] => {
  const out: LiveBlock[] = [];
  let i = 0;
  while (i < s.exercises.length) {
    const groupId = s.exercises[i].item.groupId;
    if (groupId) {
      const indices = [i];
      let j = i + 1;
      while (
        j < s.exercises.length &&
        s.exercises[j].item.groupId === groupId
      ) {
        indices.push(j);
        j += 1;
      }
      out.push(
        indices.length > 1
          ? { type: 'group', groupId, indices }
          : { type: 'single', index: i },
      );
      i = j;
    } else {
      out.push({ type: 'single', index: i });
      i += 1;
    }
  }

  return out;
};

/** Still open and short of the planned sets (or with no sets at all). */
export const hasIncompleteSets = (e: ILiveExercise): boolean => {
  if (e.status === 'done' || e.status === 'skipped') {
    return false;
  }

  return e.item.sets.length < Math.max(1, e.plannedSets);
};

export const incompleteExercises = (
  s: ILiveSession,
): { index: number; exercise: ILiveExercise }[] =>
  s.exercises
    .map((exercise, index) => ({ index, exercise }))
    .filter(({ exercise }) => hasIncompleteSets(exercise));

export const skipIncomplete = (s: ILiveSession): ILiveSession =>
  incompleteExercises(s).reduceRight(
    (acc, { index }) => skipExercise(acc, index),
    s,
  );

export const removeIncomplete = (s: ILiveSession): ILiveSession =>
  incompleteExercises(s).reduceRight(
    (acc, { index }) => removeExercise(acc, index),
    s,
  );

// Sets and rest

/** Ends the running rest; the set it followed gets the actual rest time. */
export const closeRest = (s: ILiveSession, now: number): ILiveSession => {
  const { rest } = s;
  if (!rest) {
    return s;
  }
  const taken = Math.max(
    0,
    Math.round(rest.durationSec - restRemaining(rest, now)),
  );

  return {
    ...s,
    rest: null,
    exercises: s.exercises.map((e) =>
      e.item.id === rest.itemId
        ? {
            ...e,
            item: {
              ...e.item,
              sets: e.item.sets.map((set, i) =>
                i === rest.setIndex ? { ...set, restSeconds: taken } : set,
              ),
            },
          }
        : e,
    ),
  };
};

const groupMembers = (s: ILiveSession, groupId: string): number[] =>
  s.exercises
    .map((e, i) => (e.item.groupId === groupId && isOpen(e) ? i : -1))
    .filter((i) => i >= 0);

/**
 * Logs the pending set of the current exercise. Superset: moves to the next
 * member of the round without rest; rest starts after the round. Otherwise
 * rest starts right away (configurable per exercise, skippable).
 */
export const logSet = (s: ILiveSession, now: number): ILiveSession => {
  const index = s.current;
  const e = s.exercises[index];
  if (!e) {
    return s;
  }
  const base = closeRest(s, now);
  const set: IWorkoutSet = applyStepsToSet(
    { ...e.pending, restSeconds: null },
    e.item.sequence,
  );
  const setIndex = e.item.sets.length;
  let next = patchExercise(base, index, (x) => ({
    ...x,
    status: 'active',
    startedAt: x.startedAt ?? now,
    item: { ...x.item, sets: [...x.item.sets, set] },
    pending: { ...set, notes: '' },
  }));
  next = { ...next, setTimer: null };

  const groupId = e.item.groupId;
  if (groupId) {
    const members = groupMembers(next, groupId);
    const done = setIndex + 1;
    const behind = members.find(
      (i) => i > index && next.exercises[i].item.sets.length < done,
    );
    if (behind !== undefined) {
      return { ...next, current: behind };
    }
    const first = members.find(
      (i) => next.exercises[i].item.sets.length < next.exercises[i].plannedSets,
    );
    next = { ...next, current: first ?? index };
  }

  return {
    ...next,
    rest:
      e.restSeconds > 0
        ? {
            startedAt: now,
            durationSec: e.restSeconds,
            pausedRemaining: null,
            itemId: e.item.id,
            setIndex,
            alerted: false,
          }
        : null,
  };
};

export const updateSet = (
  s: ILiveSession,
  index: number,
  setIndex: number,
  set: IWorkoutSet,
): ILiveSession =>
  patchExercise(s, index, (e) => ({
    ...e,
    item: {
      ...e.item,
      sets: e.item.sets.map((x, i) => (i === setIndex ? set : x)),
    },
  }));

export const deleteSet = (
  s: ILiveSession,
  index: number,
  setIndex: number,
): ILiveSession => {
  const itemId = s.exercises[index]?.item.id;
  const next = patchExercise(s, index, (e) => ({
    ...e,
    item: { ...e.item, sets: e.item.sets.filter((_, i) => i !== setIndex) },
  }));
  const { rest } = next;
  if (!rest || rest.itemId !== itemId) {
    return next;
  }

  return rest.setIndex === setIndex
    ? { ...next, rest: null }
    : rest.setIndex > setIndex
      ? { ...next, rest: { ...rest, setIndex: rest.setIndex - 1 } }
      : next;
};

export const adjustRest = (
  s: ILiveSession,
  deltaSec: number,
  now: number,
): ILiveSession => {
  const { rest } = s;
  if (!rest) {
    return s;
  }
  const remaining = restRemaining(rest, now);
  if (remaining + deltaSec <= 0) {
    return closeRest(s, now);
  }

  return {
    ...s,
    rest: {
      ...rest,
      durationSec: rest.durationSec + deltaSec,
      pausedRemaining:
        rest.pausedRemaining === null ? null : rest.pausedRemaining + deltaSec,
      alerted: remaining + deltaSec > 0 ? false : rest.alerted,
    },
  };
};

export const startSetTimer = (
  s: ILiveSession,
  now: number,
  targetSec: number | null,
): ILiveSession => ({
  ...closeRest(s, now),
  setTimer: { startedAt: now, pausedElapsed: null, targetSec, alerted: false },
});

/** Stops the set timer and puts the time into the pending set. */
export const stopSetTimer = (
  s: ILiveSession,
  now: number,
  field: 'holdSeconds' | 'durationSeconds',
): ILiveSession => {
  if (!s.setTimer) {
    return s;
  }
  const seconds = Math.max(1, Math.round(setTimerElapsed(s.setTimer, now)));
  const e = s.exercises[s.current];
  const next = { ...s, setTimer: null };

  return e
    ? setPending(next, s.current, { ...e.pending, [field]: seconds })
    : next;
};

// Summary and save

export const loggedSetCount = (s: ILiveSession): number =>
  s.exercises.reduce((n, e) => n + e.item.sets.length, 0);

/** The finished session as a normal workout (exercises without sets dropped). */
export const toWorkoutInput = (s: ILiveSession, now: number): IWorkoutInput => {
  const closed = closeRest(s, now);

  return {
    id: s.id,
    date: s.date,
    title: s.title.trim(),
    categoryId: null,
    calendarEntryId: null,
    planDayId: s.planDayId,
    durationMin: Math.max(1, Math.round(elapsedMs(s, now) / 60000)),
    rpe: s.rpe,
    notes: s.notes.trim(),
    exercises: closed.exercises
      .filter((e) => e.item.sets.length > 0)
      .map((e) => e.item),
  };
};

/** Local preview of a just-finished session (used before the server responds). */
export const workoutFromInput = (input: IWorkoutInput): IWorkout => {
  const at = new Date().toISOString();
  const id = input.id?.trim() || newId();

  return { ...input, id, createdAt: at, updatedAt: at };
};
