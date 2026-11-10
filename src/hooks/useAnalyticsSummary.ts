import type { IAnalyticsSummary } from '@lib/api';

import { useActivePerson } from '@contexts/useActivePerson';
import { loadAnalyticsSummary } from '@lib/api';
import { useEffect, useState } from 'react';

interface Loaded {
  key: string;
  summary: IAnalyticsSummary | null;
}

/** Code-computed stats of the active person for the last `days` days. */
export const useAnalyticsSummary = (days: number) => {
  const { activePersonId } = useActivePerson();
  const key = `${activePersonId}:${days}`;
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadAnalyticsSummary(activePersonId, days)
      .then((summary) => !cancelled && setLoaded({ key, summary }))
      .catch(() => !cancelled && setLoaded({ key, summary: null }));

    return () => {
      cancelled = true;
    };
  }, [activePersonId, days, key]);

  return {
    summary: loaded?.key === key ? loaded.summary : null,
    loading: loaded?.key !== key,
  };
};
