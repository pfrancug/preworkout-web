import type { INutritionGoalVersion } from '@lib/api';

import { useActivePerson } from '@contexts/useActivePerson';
import { subscribeToGoalHistory } from '@lib/api';
import { useEffect, useState } from 'react';

interface Loaded {
  personId: string;
  history: INutritionGoalVersion[];
}

/** Saved versions of the active person's daily goal, newest first. */
export const useGoalHistory = (): INutritionGoalVersion[] => {
  const { activePersonId } = useActivePerson();
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  useEffect(
    () =>
      subscribeToGoalHistory(activePersonId, (history) =>
        setLoaded({ personId: activePersonId, history }),
      ),
    [activePersonId],
  );

  return loaded?.personId === activePersonId
    ? [...loaded.history].reverse()
    : [];
};
