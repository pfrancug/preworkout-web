import type { IExercise } from '@lib/api';

import { normalizeExerciseName } from '../../shared/exerciseNames';

export type AliasProblem =
  | { reason: 'empty' | 'isName' | 'duplicate' }
  | { reason: 'taken'; name: string };

/**
 * Why `alias` cannot be added to `exercise` (same rules as the API):
 * no letters / digits, the exercise's own name, already on its list, or
 * the name / alias of another exercise. Null when it is fine.
 */
export const aliasProblem = (
  exercises: IExercise[],
  exercise: IExercise,
  alias: string,
): AliasProblem | null => {
  const key = normalizeExerciseName(alias);
  if (!key) {
    return { reason: 'empty' };
  }
  if (normalizeExerciseName(exercise.name) === key) {
    return { reason: 'isName' };
  }
  if (exercise.aliases.some((a) => normalizeExerciseName(a) === key)) {
    return { reason: 'duplicate' };
  }
  const owner = exercises.find(
    (e) =>
      e.id !== exercise.id &&
      [e.name, ...e.aliases].some((n) => normalizeExerciseName(n) === key),
  );

  return owner ? { reason: 'taken', name: owner.name } : null;
};
