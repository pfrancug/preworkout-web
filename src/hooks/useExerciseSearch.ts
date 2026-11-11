import { searchExerciseIds } from '@lib/api';
import { useEffect, useState } from 'react';

const DEBOUNCE_MS = 150;

interface SearchResult {
  query: string;
  ids: string[] | null;
}

/**
 * Server-side FTS5 ranking for the exercise list. Returns ranked ids for the
 * current query, or null while it is empty / loading / failed (the caller then
 * filters on the client).
 */
export const useExerciseSearch = (query: string): string[] | null => {
  const [result, setResult] = useState<SearchResult>({ query: '', ids: null });
  const q = query.trim();

  useEffect(() => {
    if (!q) {
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      searchExerciseIds(q)
        .then((ids) => !cancelled && setResult({ query: q, ids }))
        .catch(() => !cancelled && setResult({ query: q, ids: null }));
    }, DEBOUNCE_MS);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [q]);

  return q && result.query === q ? result.ids : null;
};
