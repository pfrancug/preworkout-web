import { canWakeLock } from '@lib/live/alerts';
import { useEffect, useState } from 'react';

/**
 * Keeps the screen on while `enabled` (Screen Wake Lock API). Needs a secure
 * context (HTTPS / localhost): over plain LAN http it is unsupported and the
 * hook just reports that. The lock is re-taken when the page becomes visible.
 */
export const useWakeLock = (enabled: boolean) => {
  const supported = canWakeLock();
  const [active, setActive] = useState(false);

  useEffect(() => {
    if (!enabled || !supported) {
      return;
    }
    let sentinel: WakeLockSentinel | null = null;
    let cancelled = false;
    const acquire = async () => {
      if (document.visibilityState !== 'visible' || sentinel) {
        return;
      }
      try {
        const lock = await navigator.wakeLock.request('screen');
        if (cancelled) {
          void lock.release();

          return;
        }
        sentinel = lock;
        setActive(true);
        lock.addEventListener('release', () => {
          sentinel = null;
          setActive(false);
        });
      } catch {
        setActive(false);
      }
    };
    void acquire();
    const onVisible = () => void acquire();
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
      void sentinel?.release();
      sentinel = null;
    };
  }, [enabled, supported]);

  return { supported, active: supported && enabled && active };
};
