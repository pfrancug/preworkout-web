import type { EditorDraft } from './types';
import type { DraftKind, IDraft } from '@lib/api';

import { loadDraft, removeDraft } from '@lib/api';
import { useCallback, useRef, useState } from 'react';

/** Restore does not wait longer than this for a leftover server copy. */
const SERVER_TIMEOUT_MS = 2000;

const storageKey = (personId: string, kind: DraftKind, key: string) =>
  `preworkout:draft:${personId}:${kind}:${key}`;

export const sameJson = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

const readLocal = <T>(storage: string): IDraft<T> | null => {
  try {
    const raw = localStorage.getItem(storage);

    return raw ? (JSON.parse(raw) as IDraft<T>) : null;
  } catch {
    return null;
  }
};

const writeLocal = <T>(storage: string, entry: IDraft<T>) => {
  try {
    localStorage.setItem(storage, JSON.stringify(entry));
  } catch {
    // quota / private mode
  }
};

const dropLocal = (storage: string) => {
  try {
    localStorage.removeItem(storage);
  } catch {
    // storage unavailable
  }
};

/** Whether this browser holds an unsaved draft for that editor (local only). */
export const hasLocalDraft = (
  personId: string,
  kind: DraftKind,
  key: string,
): boolean => readLocal(storageKey(personId, kind, key)) !== null;

const withTimeout = <T>(promise: Promise<T>, ms: number): Promise<T | null> =>
  Promise.race([
    promise,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), ms)),
  ]);

/**
 * Store a draft for an editor that is not open yet (e.g. the quick log
 * result for the new-workout editor): localStorage only.
 */
export const writeDraftNow = async <T>(
  personId: string,
  kind: DraftKind,
  key: string,
  data: T,
): Promise<void> => {
  const entry: IDraft<T> = {
    kind,
    key,
    data,
    updatedAt: new Date().toISOString(),
  };
  writeLocal(storageKey(personId, kind, key), entry);
};

/** Drops an editor's draft (local, and any leftover server copy). */
export const dropDraftNow = async (
  personId: string,
  kind: DraftKind,
  key: string,
): Promise<void> => {
  dropLocal(storageKey(personId, kind, key));
  await removeDraft(personId, kind, key).catch(() => undefined);
};

/**
 * Draft of an editor (plan / workout): every change is written to
 * localStorage only. The server is updated when the user explicitly saves.
 * `restore` reads localStorage; if it is empty, a leftover server draft is
 * copied locally once. `clear` drops the local copy (and any leftover server
 * draft) after a successful save.
 */
export const useEditorDraft = <T>(
  personId: string,
  kind: DraftKind,
  key: string,
): EditorDraft<T> => {
  const storage = storageKey(personId, kind, key);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [restored, setRestored] = useState(false);
  const migrated = useRef(false);

  const clear = useCallback(() => {
    dropLocal(storage);
    setSavedAt(null);
    setRestored(false);
    removeDraft(personId, kind, key).catch(() => undefined);
  }, [storage, personId, kind, key]);

  const save = useCallback(
    (value: T, base: T | null) => {
      if (base !== null && sameJson(value, base)) {
        clear();

        return;
      }
      const entry: IDraft<T> = {
        kind,
        key,
        data: value,
        updatedAt: new Date().toISOString(),
      };
      writeLocal(storage, entry);
      setSavedAt(entry.updatedAt);
    },
    [clear, kind, key, storage],
  );

  const restore = useCallback(
    async (base: T): Promise<T> => {
      let local = readLocal<T>(storage);
      if (!local && !migrated.current) {
        migrated.current = true;
        const remote = await withTimeout(
          loadDraft<T>(personId, kind, key).catch(() => null),
          SERVER_TIMEOUT_MS,
        );
        if (remote) {
          writeLocal(storage, remote);
          local = remote;
        }
      }
      if (!local) {
        return base;
      }
      if (sameJson(local.data, base)) {
        clear();

        return base;
      }
      setSavedAt(local.updatedAt);
      setRestored(true);

      return local.data;
    },
    [storage, personId, kind, key, clear],
  );

  return { savedAt, restored, restore, save, clear };
};
