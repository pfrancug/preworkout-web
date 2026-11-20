import type { IExercise, IWorkoutSet } from '@lib/api';
import type { ILiveExercise, ILiveSession } from '@lib/live/session';

import { formatSetSteps } from '../../../shared/workoutSets';
import { formatClock } from './format';

export const exerciseName = (
  e: ILiveExercise,
  byId: Map<string, IExercise>,
): string =>
  e.item.sequence.length > 1
    ? e.item.sequence.map((id) => byId.get(id)?.name ?? id).join(' → ')
    : (byId.get(e.item.exerciseId)?.name ?? e.item.exerciseId);

export const groupLabelsOf = (s: ILiveSession) => {
  const labels = new Map<string, string>();
  for (const e of s.exercises) {
    if (e.item.groupId && !labels.has(e.item.groupId)) {
      labels.set(e.item.groupId, String.fromCharCode(65 + labels.size));
    }
  }

  return labels;
};

/** "8 reps", "8 × +10 kg", "0:30", "400 m · 2:10": a logged set in words. */
export const setText = (
  set: IWorkoutSet,
  u: { reps: string; kg: string; s: string; m: string },
): string => {
  const parts: string[] = [];
  const weight = set.weightKg ? `+${set.weightKg} ${u.kg}` : null;
  const stepped = formatSetSteps(set);
  if (stepped) {
    parts.push(weight ? `${stepped} × ${weight}` : stepped);
  } else if (set.reps !== null) {
    parts.push(weight ? `${set.reps} × ${weight}` : `${set.reps} ${u.reps}`);
  } else if (weight) {
    parts.push(weight);
  }
  if (set.holdSeconds !== null) {
    parts.push(
      set.holdSeconds < 60
        ? `${set.holdSeconds} ${u.s}`
        : formatClock(set.holdSeconds),
    );
  }
  if (set.distanceM !== null) {
    parts.push(`${set.distanceM} ${u.m}`);
  }
  if (set.durationSeconds !== null) {
    parts.push(formatClock(set.durationSeconds));
  }

  return parts.join(' · ') || '•';
};
