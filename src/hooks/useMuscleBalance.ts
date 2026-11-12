import type { IMuscleBalance, MuscleMetric } from '@lib/api';

import { useActivePerson } from '@contexts/useActivePerson';
import { subscribeToMuscleBalance } from '@lib/api';
import { useEffect, useState } from 'react';

interface Loaded {
  key: string;
  data: IMuscleBalance | null;
}

export const useMuscleBalance = (
  from: string,
  to: string,
  metric: MuscleMetric,
  modalities: string[],
) => {
  const { activePersonId } = useActivePerson();
  const modalitiesKey = [...modalities].sort().join(',');
  const key = `${activePersonId}:${from}:${to}:${metric}:${modalitiesKey}`;
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  useEffect(() => {
    const list = modalitiesKey ? modalitiesKey.split(',') : [];

    return subscribeToMuscleBalance(
      activePersonId,
      { from, to },
      metric,
      list,
      (data) => setLoaded({ key, data }),
    );
  }, [activePersonId, from, to, metric, key, modalitiesKey]);

  return {
    data: loaded?.key === key ? loaded.data : null,
    loading: loaded?.key !== key,
  };
};
