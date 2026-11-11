import type { IPlanProposal } from '@lib/api';

import { useActivePerson } from '@contexts/useActivePerson';
import { subscribeToProposals } from '@lib/api';
import { useEffect, useState } from 'react';

interface Loaded {
  key: string;
  proposals: IPlanProposal[];
}

/** AI change proposals of a plan, newest first. */
export const useProposals = (planId: string) => {
  const { activePersonId } = useActivePerson();
  const key = `${activePersonId}:${planId}`;
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  useEffect(
    () =>
      subscribeToProposals(activePersonId, planId, (proposals) =>
        setLoaded({ key, proposals }),
      ),
    [activePersonId, planId, key],
  );

  const current = loaded?.key === key ? loaded : null;

  return { proposals: current?.proposals ?? [], loading: current === null };
};
