import type { IExercise } from '@lib/api';

import { subscribeToExercises } from '@lib/api';
import { useEffect, useMemo, useState } from 'react';

/** Exercise library (shared by all people), with an id -> exercise map. */
export const useExercises = () => {
  const [exercises, setExercises] = useState<IExercise[] | null>(null);

  useEffect(() => subscribeToExercises(setExercises), []);

  const byId = useMemo(
    () => new Map((exercises ?? []).map((e) => [e.id, e])),
    [exercises],
  );

  return { exercises: exercises ?? [], byId, loading: exercises === null };
};
