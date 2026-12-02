import type { IAiStatus } from '@lib/api';

import { AI_ENABLED } from '@constants/features';
import { loadAiStatus } from '@lib/api';
import { useCallback, useEffect, useState } from 'react';

/** AI provider availability (xAI key, Ollama + pulled model); `refresh` re-checks. */
export const useAiStatus = () => {
  const [status, setStatus] = useState<IAiStatus | null>(null);
  const [checking, setChecking] = useState(true);

  const refresh = useCallback(async () => {
    if (!AI_ENABLED) {
      return;
    }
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
    if (!AI_ENABLED) {
      return;
    }
    let cancelled = false;
    loadAiStatus()
      .then((s) => !cancelled && setStatus(s))
      .catch(() => !cancelled && setStatus(null))
      .finally(() => !cancelled && setChecking(false));

    return () => {
      cancelled = true;
    };
  }, []);

  return {
    status: AI_ENABLED ? status : null,
    checking: AI_ENABLED && checking,
    refresh,
  };
};
