import type { ExerciseNameProps } from './types';

import { ExerciseRefChip } from '@components/training/ExerciseRefChip';

/** Canonical library name with the exercise tooltip (plain id if unknown). */
export const ExerciseName = ({ id, byId }: ExerciseNameProps) => {
  const exercise = byId.get(id);

  return exercise ? (
    <ExerciseRefChip byId={byId} exercise={exercise} />
  ) : (
    <span className={'font-medium'}>{id}</span>
  );
};
