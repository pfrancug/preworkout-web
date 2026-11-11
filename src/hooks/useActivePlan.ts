import type { ITrainingPlan } from '@lib/api';

import { useActivePerson } from '@contexts/useActivePerson';
import { loadPlan } from '@lib/api';
import { useEffect, useState } from 'react';

import { usePlans } from './usePlans';

/** The active person's active plan with its days (null = none / loading). */
export const useActivePlan = () => {
  const { activePersonId } = useActivePerson();
  const { plans, loading } = usePlans();
  const [loaded, setLoaded] = useState<ITrainingPlan | null>(null);
  const activePlanId = plans.find((p) => p.isActive)?.id ?? null;

  useEffect(() => {
    if (!activePlanId) {
      return;
    }
    let cancelled = false;
    loadPlan(activePersonId, activePlanId)
      .then((plan) => !cancelled && setLoaded(plan))
      .catch(() => !cancelled && setLoaded(null));

    return () => {
      cancelled = true;
    };
  }, [activePersonId, activePlanId]);

  const plan = loaded?.id === activePlanId ? loaded : null;

  return {
    plan,
    plans,
    loading: loading || (!!activePlanId && !plan),
  };
};
