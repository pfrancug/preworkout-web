import type { ILiveSession } from './session';
import type { IDraft } from '@lib/api';

import { beforeEach, describe, expect, test, vi } from 'vitest';

import { LIVE_DRAFT_KEY } from './session';

vi.mock('@lib/api', () => ({
  // A server copy exists; hydrate must never read it into the live session.
  loadDraft: vi.fn(async () => ({
    kind: 'workout',
    key: 'live-session',
    data: { version: 1, id: 'remote-session', exercises: [] },
    updatedAt: '2026-01-01T00:00:00.000Z',
  })),
  removeDraft: vi.fn(async () => undefined),
}));

const localSession: ILiveSession = {
  version: 1,
  id: 'local-session',
  date: '2026-12-07',
  title: '',
  planId: null,
  planDayId: null,
  startedAt: 1000,
  pausedAt: null,
  pausedMs: 0,
  exercises: [],
  current: 0,
  rest: null,
  setTimer: null,
  notes: '',
  rpe: null,
};

const storageKey = (personId: string) =>
  `preworkout:draft:${personId}:workout:${LIVE_DRAFT_KEY}`;

const fakeStorage = () => {
  const map = new Map<string, string>();

  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
  };
};

const loadStore = async () => {
  vi.resetModules();

  return import('./store');
};

describe('hydrateLiveSession (local-only)', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', fakeStorage());
  });

  test('restores the session from localStorage and never calls the API draft loader', async () => {
    localStorage.setItem(
      storageKey('p1'),
      JSON.stringify({
        kind: 'workout',
        key: LIVE_DRAFT_KEY,
        data: localSession,
        updatedAt: '2026-12-07T10:00:00.000Z',
      } satisfies IDraft<ILiveSession>),
    );
    const store = await loadStore();
    const api = await import('@lib/api');

    await store.hydrateLiveSession('p1');

    expect(store.getLiveSession('p1')).toEqual(localSession);
    expect(vi.mocked(api.loadDraft)).not.toHaveBeenCalled();
  });

  test('does not migrate a server draft when localStorage is empty', async () => {
    const store = await loadStore();
    const api = await import('@lib/api');

    await store.hydrateLiveSession('p1');

    expect(store.getLiveSession('p1')).toBeNull();
    expect(vi.mocked(api.loadDraft)).not.toHaveBeenCalled();
  });
});
