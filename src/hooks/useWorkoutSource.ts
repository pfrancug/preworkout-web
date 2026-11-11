import type { IWorkoutSource } from '@lib/api';

import { loadQuickLogSource, loadWorkoutSource } from '@lib/api';
import { useEffect, useState } from 'react';

/**
 * Quick log source of a workout: by workout id once saved, else by the
 * source id the quick-log draft carries. Null = none (or still loading).
 */
export const useWorkoutSource = (
  personId: string,
  workoutId: string | null,
  sourceId: string | null,
): IWorkoutSource | null => {
  const [source, setSource] = useState<IWorkoutSource | null>(null);

  useEffect(() => {
    if (!workoutId && !sourceId) {
      return;
    }
    let cancelled = false;
    const load = workoutId
      ? loadWorkoutSource(personId, workoutId)
      : loadQuickLogSource(personId, sourceId as string);
    load
      .then((value) => !cancelled && setSource(value))
      .catch(() => !cancelled && setSource(null));

    return () => {
      cancelled = true;
    };
  }, [personId, workoutId, sourceId]);

  return source;
};
