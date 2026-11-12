import { useExercises } from '@hooks/useExercises';
import { rankExerciseIds } from '@lib/training';
import { useMemo } from 'react';

/**
 * Ranked exercise ids for the current query, from the already-loaded library
 * (no network). Returns null when the query is empty or the library is still
 * loading so the caller can show the unfiltered / locally filtered list.
 */
export const useExerciseSearch = (query: string): string[] | null => {
  const { exercises, loading } = useExercises();
  const q = query.trim();

  return useMemo(() => {
    if (!q || loading) {
      return null;
    }

    return rankExerciseIds(exercises, q);
  }, [exercises, loading, q]);
};
