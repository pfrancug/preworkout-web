import type { IAiReportSummary } from '@lib/api';

import { AI_ENABLED } from '@constants/features';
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

  useEffect(() => {
    if (!AI_ENABLED) {
      return;
    }

    return subscribeToReports(activePersonId, (reports) =>
      setLoaded({ personId: activePersonId, reports }),
    );
  }, [activePersonId]);

  const current =
    AI_ENABLED && loaded?.personId === activePersonId ? loaded : null;

  return {
    reports: current?.reports ?? [],
    loading: AI_ENABLED && current === null,
  };
};
