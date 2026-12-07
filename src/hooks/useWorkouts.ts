import type { IWorkoutSummary } from '@lib/api';

import { useActivePerson } from '@contexts/useActivePerson';
import { refreshWorkouts, subscribeToWorkouts } from '@lib/api';
import { useCallback, useEffect, useState } from 'react';

/** Workout log summaries of the active person (newest first). */
export const useWorkouts = () => {
  const { activePersonId } = useActivePerson();
  const [workouts, setWorkouts] = useState<IWorkoutSummary[] | null>(null);
  const [error, setError] = useState<Error | null>(null);

  useEffect(
    () =>
      subscribeToWorkouts(
        activePersonId,
        (data) => setWorkouts(data),
        (loadError) => setError(loadError),
      ),
    [activePersonId],
  );

  const retry = useCallback(async () => {
    setError(null);
    await refreshWorkouts(activePersonId);
  }, [activePersonId]);

  return {
    workouts: workouts ?? [],
    loading: workouts === null && error === null,
    error,
    retry,
  };
};
