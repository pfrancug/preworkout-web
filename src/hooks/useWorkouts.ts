import type { IWorkoutSummary } from '@lib/api';

import { useActivePerson } from '@contexts/useActivePerson';
import { subscribeToWorkouts } from '@lib/api';
import { useEffect, useState } from 'react';

/** Workout log summaries of the active person (newest first). */
export const useWorkouts = () => {
  const { activePersonId } = useActivePerson();
  const [workouts, setWorkouts] = useState<IWorkoutSummary[] | null>(null);

  useEffect(
    () => subscribeToWorkouts(activePersonId, setWorkouts),
    [activePersonId],
  );

  return { workouts: workouts ?? [], loading: workouts === null };
};
