import type { ITrainingPlanSummary } from '@lib/api';

import { useActivePerson } from '@contexts/useActivePerson';
import { subscribeToPlans } from '@lib/api';
import { useEffect, useState } from 'react';

/** Training plan summaries of the active person (active plan first). */
export const usePlans = () => {
  const { activePersonId } = useActivePerson();
  const [plans, setPlans] = useState<ITrainingPlanSummary[] | null>(null);

  useEffect(() => subscribeToPlans(activePersonId, setPlans), [activePersonId]);

  return { plans: plans ?? [], loading: plans === null };
};
