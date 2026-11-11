import type { IAnalyticsSummary } from '@lib/api';

import { useActivePerson } from '@contexts/useActivePerson';
import { subscribeToAnalyticsSummary } from '@lib/api';
import { useEffect, useState } from 'react';

interface Loaded {
  key: string;
  summary: IAnalyticsSummary | null;
}

/**
 * Code-computed stats of the active person for the last `days` days; refreshed
 * after diary, calendar, workout or goal changes.
 */
export const useAnalyticsSummary = (days: number) => {
  const { activePersonId } = useActivePerson();
  const key = `${activePersonId}:${days}`;
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  useEffect(
    () =>
      subscribeToAnalyticsSummary(activePersonId, days, (summary) =>
        setLoaded({ key, summary }),
      ),
    [activePersonId, days, key],
  );

  return {
    summary: loaded?.key === key ? loaded.summary : null,
    loading: loaded?.key !== key,
  };
};
