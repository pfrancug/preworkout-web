import type { EditorDraft } from './types';
import type { DraftKind, IDraft } from '@lib/api';

import { loadDraft, putDraft, removeDraft } from '@lib/api';
import { useCallback, useEffect, useRef, useState } from 'react';

/** Server copy follows the localStorage copy after this pause in typing. */
const SERVER_DEBOUNCE_MS = 400;
/** Restore does not wait longer than this for the server copy. */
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

/** Whether this browser holds an unsaved draft for that editor (fast, local only). */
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
 * result for the new-workout editor): localStorage now, server right after.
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
  try {
    localStorage.setItem(
      storageKey(personId, kind, key),
      JSON.stringify(entry),
    );
  } catch {
    // storage unavailable: the server copy below is enough
  }
  await putDraft(personId, kind, key, data, entry.updatedAt).catch(
    () => undefined,
  );
};

/** Drops an editor's draft (local + server) without the editor being open. */
export const dropDraftNow = async (
  personId: string,
  kind: DraftKind,
  key: string,
): Promise<void> => {
  try {
    localStorage.removeItem(storageKey(personId, kind, key));
  } catch {
    // storage unavailable
  }
  await removeDraft(personId, kind, key).catch(() => undefined);
};

/**
 * Draft of an editor (plan / workout): every change is written synchronously
 * to localStorage (a reload cannot lose it) and, debounced, to the drafts
 * table. `restore` picks the newer of both; `clear` drops both.
 */
export const useEditorDraft = <T>(
  personId: string,
  kind: DraftKind,
  key: string,
): EditorDraft<T> => {
  const storage = storageKey(personId, kind, key);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [restored, setRestored] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<IDraft<T> | null>(null);

  const flush = useCallback(() => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    const entry = pending.current;
    pending.current = null;
    if (entry) {
      putDraft(personId, kind, key, entry.data, entry.updatedAt).catch(
        () => undefined,
      );
    }
  }, [personId, kind, key]);

  // Leaving the editor (or the page) sends the last change right away
  useEffect(() => {
    window.addEventListener('pagehide', flush);

    return () => {
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, [flush]);

  const schedule = useCallback(
    (entry: IDraft<T>) => {
      pending.current = entry;
      if (timer.current) {
        clearTimeout(timer.current);
      }
      timer.current = setTimeout(flush, SERVER_DEBOUNCE_MS);
    },
    [flush],
  );

  const clear = useCallback(() => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    pending.current = null;
    try {
      localStorage.removeItem(storage);
    } catch {
      // storage unavailable: the server copy is removed below
    }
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
      try {
        localStorage.setItem(storage, JSON.stringify(entry));
      } catch {
        // quota / private mode: the server copy still follows
      }
      setSavedAt(entry.updatedAt);
      schedule(entry);
    },
    [clear, kind, key, storage, schedule],
  );

  const restore = useCallback(
    async (base: T): Promise<T> => {
      const local = readLocal<T>(storage);
      const remote = await withTimeout(
        loadDraft<T>(personId, kind, key).catch(() => null),
        SERVER_TIMEOUT_MS,
      );
      const best =
        local && remote
          ? local.updatedAt >= remote.updatedAt
            ? local
            : remote
          : (local ?? remote);
      if (!best) {
        return base;
      }
      if (sameJson(best.data, base)) {
        clear();

        return base;
      }
      if (best === local && (!remote || remote.updatedAt < local.updatedAt)) {
        schedule(local);
      } else if (best === remote) {
        try {
          localStorage.setItem(storage, JSON.stringify(remote));
        } catch {
          // ignore
        }
      }
      setSavedAt(best.updatedAt);
      setRestored(true);

      return best.data;
    },
    [storage, personId, kind, key, clear, schedule],
  );

  return { savedAt, restored, restore, save, clear };
};
