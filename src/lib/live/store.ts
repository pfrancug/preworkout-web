import type { ILiveSession } from './session';
import type { IDraft } from '@lib/api';

import { loadDraft, removeDraft } from '@lib/api';

import { LIVE_DRAFT_KEY } from './session';

/**
 * Active live session per person, kept only in memory + localStorage
 * (written on every change so a reload on this device never loses a set).
 * The server is updated only when the workout is finished or discarded.
 */

const KIND = 'workout';

const storageKey = (personId: string) =>
  `preworkout:draft:${personId}:${KIND}:${LIVE_DRAFT_KEY}`;

const cache = new Map<string, ILiveSession | null>();
const listeners = new Set<() => void>();
const hydrated = new Set<string>();
/** Last change time per person (ISO), compared when migrating an old server copy. */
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
      // Drop a leftover server draft from before local-only storage.
      removeDraft(personId, KIND, LIVE_DRAFT_KEY).catch(() => undefined);
    }
  } catch {
    // quota / private mode
  }
  notify();
};

/**
 * Restore from localStorage. If this device has no copy, migrate a leftover
 * server draft into localStorage once (no write-back).
 */
export const hydrateLiveSession = async (personId: string) => {
  if (hydrated.has(personId)) {
    return;
  }
  hydrated.add(personId);
  getLiveSession(personId);
  if (cache.get(personId)) {
    return;
  }
  const remote = await loadDraft<ILiveSession>(
    personId,
    KIND,
    LIVE_DRAFT_KEY,
  ).catch(() => null);
  if (!remote || !isSession(remote.data)) {
    return;
  }
  cache.set(personId, remote.data);
  changedAt.set(personId, remote.updatedAt);
  try {
    localStorage.setItem(storageKey(personId), JSON.stringify(remote));
  } catch {
    // ignore
  }
  notify();
};

export const subscribeLiveSession = (listener: () => void) => {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
};

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (!e.key?.endsWith(`:${KIND}:${LIVE_DRAFT_KEY}`)) {
      return;
    }
    cache.clear();
    notify();
  });
}
