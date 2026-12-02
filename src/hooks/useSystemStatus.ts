import type { ISystemStatus } from '@lib/api';

import { AI_ENABLED } from '@constants/features';
import { loadSystemStatus } from '@lib/api';
import { useCallback, useEffect, useState } from 'react';

const POLL_MS = 5000;

/** System status, refreshed every 5 s while the tab is visible. */
export const useSystemStatus = () => {
  const [status, setStatus] = useState<ISystemStatus | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!AI_ENABLED) {
      return;
    }
    try {
      setStatus(await loadSystemStatus());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    if (!AI_ENABLED) {
      return;
    }
    let cancelled = false;
    const tick = () => {
      if (document.visibilityState !== 'visible') {
        return;
      }
      loadSystemStatus()
        .then((s) => {
          if (!cancelled) {
            setStatus(s);
            setError(null);
          }
        })
        .catch((err: unknown) => {
          if (!cancelled) {
            setError(err instanceof Error ? err.message : String(err));
          }
        });
    };
    tick();
    const timer = window.setInterval(tick, POLL_MS);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  return { status, error, refresh };
};
