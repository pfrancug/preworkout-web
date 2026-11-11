import type { INutritionGoal } from '@lib/api';

import { useActivePerson } from '@contexts/useActivePerson';
import { subscribeToNutritionGoal } from '@lib/api';
import { useEffect, useState } from 'react';

interface Loaded {
  personId: string;
  goal: INutritionGoal | null;
}

/** Saved daily kcal / macro goal of the active person. */
export const useNutritionGoal = () => {
  const { activePersonId } = useActivePerson();
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  useEffect(
    () =>
      subscribeToNutritionGoal(activePersonId, (goal) =>
        setLoaded({ personId: activePersonId, goal }),
      ),
    [activePersonId],
  );

  const current = loaded?.personId === activePersonId ? loaded : null;

  return { goal: current?.goal ?? null, loading: current === null };
};
