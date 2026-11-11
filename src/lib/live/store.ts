import type { ILiveSession } from './session';
import type { IDraft } from '@lib/api';

import { loadDraft, putDraft, removeDraft } from '@lib/api';

import { LIVE_DRAFT_KEY } from './session';

/**
 * Active live session per person: memory + localStorage (written on every
 * change, so a reload never loses a set) + the drafts table (debounced, so
 * another device / a cleared browser can pick it up). Same storage key format
 * as the editor drafts (`useEditorDraft`).
 */

const KIND = 'workout';
const SERVER_DEBOUNCE_MS = 800;

const storageKey = (personId: string) =>
  `preworkout:draft:${personId}:${KIND}:${LIVE_DRAFT_KEY}`;

const cache = new Map<string, ILiveSession | null>();
const listeners = new Set<() => void>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();
const hydrated = new Set<string>();
/** Last change time per person (ISO), compared with the server copy. */
const changedAt = new Map<string, string>();

const notify = () => listeners.forEach((l) => l());

const isSession = (value: unknown): value is ILiveSession =>
  !!value &&
  typeof value === 'object' &&
  (value as ILiveSession).version === 1 &&
  Array.isArray((value as ILiveSession).exercises);

const readLocal = (personId: string): IDraft<ILiveSession> | null => {
  try {
    const raw = localStorage.getItem(storageKey(personId));
    const entry = raw ? (JSON.parse(raw) as IDraft<ILiveSession>) : null;

    return entry && isSession(entry.data) ? entry : null;
  } catch {
    return null;
  }
};

export const getLiveSession = (personId: string): ILiveSession | null => {
  if (!cache.has(personId)) {
    const local = readLocal(personId);
    cache.set(personId, local?.data ?? null);
    if (local) {
      changedAt.set(personId, local.updatedAt);
    }
  }

  return cache.get(personId) ?? null;
};

const pushServer = (personId: string) => {
  const pending = timers.get(personId);
  if (pending) {
    clearTimeout(pending);
  }
  timers.set(
    personId,
    setTimeout(() => {
      timers.delete(personId);
      const session = cache.get(personId);
      const at = changedAt.get(personId) ?? new Date().toISOString();
      (session
        ? putDraft(personId, KIND, LIVE_DRAFT_KEY, session, at)
        : removeDraft(personId, KIND, LIVE_DRAFT_KEY)
      ).catch(() => undefined);
    }, SERVER_DEBOUNCE_MS),
  );
};

export const setLiveSession = (
  personId: string,
  session: ILiveSession | null,
) => {
  const at = new Date().toISOString();
  cache.set(personId, session);
  changedAt.set(personId, at);
  try {
    if (session) {
      localStorage.setItem(
        storageKey(personId),
        JSON.stringify({
          kind: KIND,
          key: LIVE_DRAFT_KEY,
          data: session,
          updatedAt: at,
        } satisfies IDraft<ILiveSession>),
      );
    } else {
      localStorage.removeItem(storageKey(personId));
    }
  } catch {
    // quota / private mode: the server copy still follows
  }
  pushServer(personId);
  notify();
};

/** Sends a pending change now (page hidden / closed). */
export const flushLiveSession = () => {
  for (const [personId, timer] of timers) {
    clearTimeout(timer);
    timers.delete(personId);
    const session = cache.get(personId);
    const at = changedAt.get(personId) ?? new Date().toISOString();
    (session
      ? putDraft(personId, KIND, LIVE_DRAFT_KEY, session, at, {
          keepalive: true,
        })
      : removeDraft(personId, KIND, LIVE_DRAFT_KEY, { keepalive: true })
    ).catch(() => undefined);
  }
};

/** Once per person: a newer server copy (other device) wins over the local one. */
export const hydrateLiveSession = async (personId: string) => {
  if (hydrated.has(personId)) {
    return;
  }
  hydrated.add(personId);
  const remote = await loadDraft<ILiveSession>(
    personId,
    KIND,
    LIVE_DRAFT_KEY,
  ).catch(() => null);
  getLiveSession(personId);
  const localAt = changedAt.get(personId);
  if (
    remote &&
    isSession(remote.data) &&
    (!localAt || remote.updatedAt > localAt)
  ) {
    cache.set(personId, remote.data);
    changedAt.set(personId, remote.updatedAt);
    try {
      localStorage.setItem(storageKey(personId), JSON.stringify(remote));
    } catch {
      // ignore
    }
    notify();
  } else if (!remote && cache.get(personId)) {
    pushServer(personId);
  }
};

export const subscribeLiveSession = (listener: () => void) => {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
};

if (typeof window !== 'undefined') {
  // Another tab changed it
  window.addEventListener('storage', (e) => {
    if (!e.key?.endsWith(`:${KIND}:${LIVE_DRAFT_KEY}`)) {
      return;
    }
    cache.clear();
    notify();
  });
  window.addEventListener('pagehide', flushLiveSession);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      flushLiveSession();
    }
  });
}
