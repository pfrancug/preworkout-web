import type { ILiveSession } from '@lib/live/session';

import { useActivePerson } from '@contexts/useActivePerson';
import {
  getLiveSession,
  hydrateLiveSession,
  setLiveSession,
  subscribeLiveSession,
} from '@lib/live/store';
import { useCallback, useEffect, useSyncExternalStore } from 'react';

/** The active person's live workout (null = none), shared by every component. */
export const useLiveSession = () => {
  const { activePersonId } = useActivePerson();
  const session = useSyncExternalStore(subscribeLiveSession, () =>
    getLiveSession(activePersonId),
  );

  useEffect(() => {
    void hydrateLiveSession(activePersonId);
  }, [activePersonId]);

  const set = useCallback(
    (next: ILiveSession | null) => setLiveSession(activePersonId, next),
    [activePersonId],
  );

  /** Applies a change to the latest stored session (no stale closures). */
  const update = useCallback(
    (fn: (s: ILiveSession) => ILiveSession) => {
      const current = getLiveSession(activePersonId);
      if (current) {
        setLiveSession(activePersonId, fn(current));
      }
    },
    [activePersonId],
  );

  return { session, set, update, personId: activePersonId };
};
