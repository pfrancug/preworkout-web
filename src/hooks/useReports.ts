import type { IAiReportSummary } from '@lib/api';

import { useActivePerson } from '@contexts/useActivePerson';
import { subscribeToReports } from '@lib/api';
import { useEffect, useState } from 'react';

interface Loaded {
  personId: string;
  reports: IAiReportSummary[];
}

/** Saved AI reports of the active person, newest first. */
export const useReports = () => {
  const { activePersonId } = useActivePerson();
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  useEffect(
    () =>
      subscribeToReports(activePersonId, (reports) =>
        setLoaded({ personId: activePersonId, reports }),
      ),
    [activePersonId],
  );

  const current = loaded?.personId === activePersonId ? loaded : null;

  return { reports: current?.reports ?? [], loading: current === null };
};
