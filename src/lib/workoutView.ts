import type { IWorkoutExercise, IWorkoutSet } from '@lib/api';

import { formatSetSteps } from '../../shared/workoutSets';

export interface ViewUnits {
  reps: string;
  seconds: string;
  minutes: string;
  kg: string;
  m: string;
}

/** "40 min", "1:30 min", "45 s". */
export const formatSeconds = (seconds: number, units: ViewUnits): string => {
  if (seconds >= 60 && seconds % 60 === 0) {
    return `${seconds / 60} ${units.minutes}`;
  }
  if (seconds > 60) {
    const s = seconds % 60;

    return `${Math.floor(seconds / 60)}:${String(s).padStart(2, '0')} ${units.minutes}`;
  }

  return `${seconds} ${units.seconds}`;
};

/** Main value of a set: "8", "30 s", "40 min", "200 m". */
export const setValue = (set: IWorkoutSet, units: ViewUnits): string =>
  formatSetSteps(set) ??
  (set.reps !== null
    ? `${set.reps}`
    : set.holdSeconds !== null
      ? formatSeconds(set.holdSeconds, units)
      : set.durationSeconds !== null
        ? formatSeconds(set.durationSeconds, units)
        : set.distanceM !== null
          ? `${set.distanceM} ${units.m}`
          : '–');

/** m:ss, or h:mm:ss past one hour. */
export const formatClock = (seconds: number): string => {
  const total = Math.max(0, Math.round(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  return `${m}:${String(s).padStart(2, '0')}`;
};

/** A timed block (e.g. a 40-minute skill session): one set, time only. */
export const isTimedSession = (item: IWorkoutExercise): boolean =>
  item.sets.length === 1 &&
  item.sets[0].reps === null &&
  item.sets[0].holdSeconds === null &&
  item.sets[0].durationSeconds !== null;

/** A session/block is stored with kind = session (legacy rows are backfilled). */
export const isSessionBlock = (item: IWorkoutExercise): boolean =>
  item.kind === 'session';

/** The rest of the exercise when every set has the same one, else null. */
export const commonRest = (item: IWorkoutExercise): number | null => {
  const rests = item.sets.map((s) => s.restSeconds);

  return rests.length > 0 && rests.every((r) => r === rests[0])
    ? rests[0]
    : null;
};

/** Consecutive exercises with the same superset id, in order. */
export const groupWorkoutItems = (
  items: IWorkoutExercise[],
): {
  groupId: string | null;
  items: { item: IWorkoutExercise; index: number }[];
}[] => {
  const groups: {
    groupId: string | null;
    items: { item: IWorkoutExercise; index: number }[];
  }[] = [];
  items.forEach((item, index) => {
    const last = groups[groups.length - 1];
    if (item.groupId && last && last.groupId === item.groupId) {
      last.items.push({ item, index });
    } else {
      groups.push({ groupId: item.groupId, items: [{ item, index }] });
    }
  });

  return groups;
};
