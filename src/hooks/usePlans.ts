import type { ITrainingPlanSummary } from '@lib/api';

import { useActivePerson } from '@contexts/useActivePerson';
import { refreshPlans, subscribeToPlans } from '@lib/api';
import { useCallback, useEffect, useState } from 'react';

/** Training plan summaries of the active person (active plan first). */
export const usePlans = () => {
  const { activePersonId } = useActivePerson();
  const [plans, setPlans] = useState<ITrainingPlanSummary[] | null>(null);
  const [error, setError] = useState<Error | null>(null);

  useEffect(
    () =>
      subscribeToPlans(
        activePersonId,
        (data) => setPlans(data),
        (loadError) => setError(loadError),
      ),
    [activePersonId],
  );

  const retry = useCallback(async () => {
    setError(null);
    await refreshPlans(activePersonId);
  }, [activePersonId]);

  return {
    plans: plans ?? [],
    loading: plans === null && error === null,
    error,
    retry,
  };
};
