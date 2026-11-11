import { DEFAULT_REST_SECONDS } from '@lib/live/session';
import { useCallback, useState } from 'react';

export interface LivePrefs {
  sound: boolean;
  vibrate: boolean;
  /** Rest for exercises without a plan target (seconds). */
  defaultRest: number;
}

const KEY = 'preworkout:live:prefs';
const DEFAULTS: LivePrefs = {
  sound: true,
  vibrate: true,
  defaultRest: DEFAULT_REST_SECONDS,
};

const read = (): LivePrefs => {
  try {
    const raw = localStorage.getItem(KEY);

    return raw
      ? { ...DEFAULTS, ...(JSON.parse(raw) as Partial<LivePrefs>) }
      : DEFAULTS;
  } catch {
    return DEFAULTS;
  }
};

/** Device preferences of the live workout (this browser only). */
export const useLivePrefs = () => {
  const [prefs, setPrefs] = useState<LivePrefs>(read);

  const update = useCallback((values: Partial<LivePrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...values };
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        // storage unavailable: keeps working for this visit
      }

      return next;
    });
  }, []);

  return { prefs, update };
};
