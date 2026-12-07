import type { IAnalyticsSummary } from '@lib/api';

import { useActivePerson } from '@contexts/useActivePerson';
import { subscribeToAnalyticsSummary } from '@lib/api';
import { useEffect, useState } from 'react';

interface Loaded {
  key: string;
  summary: IAnalyticsSummary | null;
  error: Error | null;
}

/**
 * Code-computed stats of the active person for the last `days` days; refreshed
 * after diary, calendar, workout or goal changes. A failed load sets `error`
 * (and ends `loading`) instead of masquerading as an empty summary.
 */
export const useAnalyticsSummary = (days: number) => {
  const { activePersonId } = useActivePerson();
  const key = `${activePersonId}:${days}`;
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  useEffect(
    () =>
      subscribeToAnalyticsSummary(
        activePersonId,
        days,
        (summary) => setLoaded({ key, summary, error: null }),
        (error) =>
          setLoaded((prev) => ({
            key,
            summary: prev?.key === key ? prev.summary : null,
            error,
          })),
      ),
    [activePersonId, days, key],
  );

  return {
    summary: loaded?.key === key ? loaded.summary : null,
    loading: loaded?.key !== key,
    error: loaded?.key === key ? loaded.error : null,
  };
};
