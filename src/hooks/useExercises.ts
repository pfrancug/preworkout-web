import type { IExercise } from '@lib/api';

import { subscribeToExercises } from '@lib/api';
import { readCachedExercises } from '@lib/exercises/cache';
import { useEffect, useMemo, useState } from 'react';

/** Exercise library (shared by all people), with an id -> exercise map. */
export const useExercises = () => {
  const [exercises, setExercises] = useState<IExercise[] | null>(null);

  useEffect(() => {
    let active = true;
    void readCachedExercises().then((cached) => {
      if (active && cached) {
        setExercises(cached);
      }
    });
    const unsub = subscribeToExercises((data) => {
      if (active && data) {
        setExercises(data);
      }
    });

    return () => {
      active = false;
      unsub();
    };
  }, []);

  const byId = useMemo(
    () => new Map((exercises ?? []).map((e) => [e.id, e])),
    [exercises],
  );

  return { exercises: exercises ?? [], byId, loading: exercises === null };
};
