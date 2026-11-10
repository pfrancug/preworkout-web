import type { IAiStatus } from '@lib/api';

import { loadAiStatus } from '@lib/api';
import { useCallback, useEffect, useState } from 'react';

/** AI provider availability (xAI key, Ollama + pulled model); `refresh` re-checks. */
export const useAiStatus = () => {
  const [status, setStatus] = useState<IAiStatus | null>(null);
  const [checking, setChecking] = useState(true);

  const refresh = useCallback(async () => {
    setChecking(true);
    try {
      setStatus(await loadAiStatus());
    } catch {
      setStatus(null);
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    loadAiStatus()
      .then((s) => !cancelled && setStatus(s))
      .catch(() => !cancelled && setStatus(null))
      .finally(() => !cancelled && setChecking(false));

    return () => {
      cancelled = true;
    };
  }, []);

  return { status, checking, refresh };
};
