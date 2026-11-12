import { invalidateAnalytics } from '@lib/api/analytics';
import { invalidateResource } from '@lib/api/store';
import {
  flushOutbox,
  type IOutboxItem,
  listOutbox,
  subscribeOutbox,
} from '@lib/outbox/outbox';
import { useCallback, useEffect, useState } from 'react';

export const OUTBOX_FLUSHED_EVENT = 'preworkout:outbox-flushed';

const refreshCaches = async (flushed: IOutboxItem[]): Promise<void> => {
  const byPerson = new Map<string, Set<IOutboxItem['kind']>>();
  for (const item of flushed) {
    const kinds = byPerson.get(item.personId) ?? new Set();
    kinds.add(item.kind);
    byPerson.set(item.personId, kinds);
  }
  for (const [personId, kinds] of byPerson) {
    if (
      kinds.has('diary') ||
      kinds.has('calendar-note') ||
      kinds.has('calendar-entry-note') ||
      kinds.has('workout')
    ) {
      await invalidateAnalytics(personId);
    }
    if (kinds.has('calendar-note')) {
      await invalidateResource(`calendarNotes:${personId}`);
    }
    if (kinds.has('calendar-entry-note') || kinds.has('workout')) {
      await invalidateResource(`calendarEntries:${personId}`);
    }
    if (kinds.has('plan')) {
      await invalidateResource(`plans:${personId}`);
    }
    if (kinds.has('workout')) {
      await invalidateResource(`workouts:${personId}`);
    }
  }
  if (flushed.length > 0 && typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(OUTBOX_FLUSHED_EVENT, { detail: { items: flushed } }),
    );
  }
};

/** Pending explicit saves and automatic retry when the network is back. */
export const useOutbox = () => {
  const [pending, setPending] = useState(0);

  const refresh = useCallback(async () => {
    const items = await listOutbox();
    setPending(items.length);
  }, []);

  const flush = useCallback(async () => {
    const flushed = await flushOutbox();
    if (flushed.length > 0) {
      await refreshCaches(flushed);
    }
    await refresh();
  }, [refresh]);

  useEffect(() => {
    const start = window.setTimeout(() => {
      void refresh();
      void flush();
    }, 0);
    const unsub = subscribeOutbox(() => {
      void refresh();
    });
    const onOnline = () => {
      void flush();
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void flush();
      }
    };
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      window.clearTimeout(start);
      unsub();
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [flush, refresh]);

  return { pending, flush };
};
