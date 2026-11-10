import type { IPlanDay, IPlanExercise, ITrainingPlan } from '@lib/api';

import { useActivePerson } from '@contexts/useActivePerson';
import { loadPlan } from '@lib/api';
import { useEffect, useMemo, useState } from 'react';

import { usePlans } from './usePlans';

interface PlanDayResult {
  plan: ITrainingPlan | null;
  day: IPlanDay | null;
  /** Plan exercise id -> target (for showing targets while logging). */
  targets: Map<string, IPlanExercise>;
  loading: boolean;
}

interface Resolved {
  dayId: string;
  plan: ITrainingPlan | null;
}

/**
 * Resolves a plan day (and its plan) by day id. `planIdHint` avoids loading
 * every plan when the caller already knows which plan the day belongs to.
 */
export const usePlanDay = (
  dayId: string | null,
  planIdHint: string | null = null,
): PlanDayResult => {
  const { activePersonId } = useActivePerson();
  const { plans, loading: plansLoading } = usePlans();
  const [resolved, setResolved] = useState<Resolved | null>(null);

  const candidateIds = useMemo(
    () => (planIdHint ? [planIdHint] : plans.map((p) => p.id)),
    [planIdHint, plans],
  );
  const waitForPlans = !planIdHint && plansLoading;

  useEffect(() => {
    if (!dayId || waitForPlans) {
      return;
    }
    let cancelled = false;
    const find = async () => {
      for (const id of candidateIds) {
        const loaded = await loadPlan(activePersonId, id).catch(() => null);
        if (loaded?.days.some((d) => d.id === dayId)) {
          return loaded;
        }
      }

      return null;
    };
    void find().then((plan) => !cancelled && setResolved({ dayId, plan }));

    return () => {
      cancelled = true;
    };
  }, [activePersonId, candidateIds, dayId, waitForPlans]);

  const plan = dayId && resolved?.dayId === dayId ? resolved.plan : null;
  const day = plan?.days.find((d) => d.id === dayId) ?? null;
  const targets = useMemo(
    () => new Map((day?.exercises ?? []).map((e) => [e.id, e])),
    [day],
  );

  return {
    plan,
    day,
    targets,
    loading: !!dayId && resolved?.dayId !== dayId,
  };
};
