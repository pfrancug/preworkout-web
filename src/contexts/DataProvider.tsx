import type { IRow } from '@app-types/types';
import type { IRowData } from '@lib/api';
import type { IOutboxItem } from '@lib/outbox/outbox';
import type { ReactNode } from 'react';

import { OUTBOX_FLUSHED_EVENT } from '@hooks/useOutbox';
import { loadUserData, saveUserData } from '@lib/api';
import { fromStorageFormat } from '@lib/data-format';
import { ensureTodayAndFillGaps, persistableDiaryRows } from '@lib/diary';
import { isQueuedSave } from '@lib/outbox/outbox';
import {
  startTransition,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { toast } from 'sonner';

import { DataContext } from './DataContext';
import { useActivePerson } from './useActivePerson';

// Convert IRow to IRowData for storage
// Format date as YYYY-MM-DD in local timezone to avoid UTC shift
const toLocalDateString = (date: Date): string => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');

  return `${y}-${m}-${d}`;
};

const toStorageFormat = (rows: IRow[]): IRowData[] =>
  rows.map((row) => ({
    ...row,
    date: toLocalDateString(row.date),
  }));

const draftKey = (personId: string) =>
  `preworkout:draft:${personId}:diary:full`;

const readDiaryDraft = (personId: string): IRow[] | null => {
  try {
    const raw = localStorage.getItem(draftKey(personId));
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as { data?: IRowData[] };
    if (!Array.isArray(parsed.data)) {
      return null;
    }

    return fromStorageFormat(parsed.data);
  } catch {
    return null;
  }
};

const writeDiaryDraft = (personId: string, rows: IRow[]) => {
  try {
    localStorage.setItem(
      draftKey(personId),
      JSON.stringify({
        kind: 'diary',
        key: 'full',
        data: toStorageFormat(rows),
        updatedAt: new Date().toISOString(),
      }),
    );
  } catch {
    // quota / private mode
  }
};

const clearDiaryDraft = (personId: string) => {
  try {
    localStorage.removeItem(draftKey(personId));
  } catch {
    // storage unavailable
  }
};

const snapshot = (rows: IRow[] | null, knownIds?: Set<number>): string =>
  JSON.stringify(
    rows ? toStorageFormat(persistableDiaryRows(rows, knownIds)) : [],
  );

// Wrapper type to track loading state without separate setState
type DataState =
  | { status: 'loading' }
  | { status: 'loaded'; data: IRow[] | null };

export const DataProvider = ({ children }: { children: ReactNode }) => {
  const { activePersonId } = useActivePerson();
  const [state, setState] = useState<DataState>({ status: 'loading' });
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const lastSavedRef = useRef('[]');
  const dataRef = useRef<IRow[] | null>(null);
  const serverIdsRef = useRef<Set<number>>(new Set());

  // Load the server diary once, then overlay a local draft if this device has one.
  useEffect(() => {
    setState({ status: 'loading' });
    setDirty(false);
    loadUserData(activePersonId)
      .then((data) => {
        const serverRows = data ? fromStorageFormat(data) : [];
        serverIdsRef.current = new Set(serverRows.map((row) => row.id));
        const rows = ensureTodayAndFillGaps(serverRows);
        const draft = readDiaryDraft(activePersonId);
        const loaded = draft ? ensureTodayAndFillGaps(draft) : rows;
        const isDirty =
          snapshot(loaded, serverIdsRef.current) !==
          snapshot(serverRows, serverIdsRef.current);
        lastSavedRef.current = snapshot(serverRows, serverIdsRef.current);
        dataRef.current = loaded;
        startTransition(() => {
          setDirty(isDirty);
          setState({ status: 'loaded', data: loaded });
        });
      })
      .catch(() => {
        // Stay in loading state: never treat a failed load as an empty diary
        toast.error(
          'Failed to load data. Is the local API server running (npm run dev:server)?',
        );
      });
  }, [activePersonId]);

  const dataSet = state.status === 'loaded' ? state.data : null;
  const isLoading = state.status === 'loading';
  dataRef.current = dataSet;

  const setDataSet = useCallback(
    (data: IRow[] | null | ((prev: IRow[] | null) => IRow[] | null)) => {
      setState((prevState) => {
        const currentData =
          prevState.status === 'loaded' ? prevState.data : null;
        const newData = typeof data === 'function' ? data(currentData) : data;
        dataRef.current = newData;

        return { status: 'loaded', data: newData };
      });
    },
    [],
  );

  // Persist unsaved edits to localStorage only; the server is updated in save().
  useEffect(() => {
    if (state.status !== 'loaded') {
      return;
    }
    const snap = snapshot(state.data, serverIdsRef.current);
    if (snap === lastSavedRef.current) {
      clearDiaryDraft(activePersonId);
      setDirty(false);

      return;
    }
    if (state.data) {
      writeDiaryDraft(
        activePersonId,
        persistableDiaryRows(state.data, serverIdsRef.current),
      );
      setDirty(true);
    } else {
      clearDiaryDraft(activePersonId);
      setDirty(false);
    }
  }, [state, activePersonId]);

  const save = useCallback(async () => {
    const dataToSave = dataRef.current;
    if (!dataToSave) {
      return;
    }
    const persistable = persistableDiaryRows(dataToSave, serverIdsRef.current);
    setSaving(true);
    try {
      await saveUserData(activePersonId, toStorageFormat(persistable));
      lastSavedRef.current = snapshot(persistable, serverIdsRef.current);
      clearDiaryDraft(activePersonId);
      setDirty(false);
    } catch (error) {
      if (isQueuedSave(error)) {
        lastSavedRef.current = snapshot(persistable, serverIdsRef.current);
        clearDiaryDraft(activePersonId);
        setDirty(false);

        return;
      }
      toast.error('Failed to save data.');
    } finally {
      setSaving(false);
    }
  }, [activePersonId]);

  // After a queued diary save reaches the server, reload unless the user is mid-edit.
  useEffect(() => {
    const onFlush = (event: Event) => {
      const items = (event as CustomEvent<{ items: IOutboxItem[] }>).detail
        ?.items;
      if (
        dirty ||
        !items?.some(
          (item) => item.kind === 'diary' && item.personId === activePersonId,
        )
      ) {
        return;
      }
      void loadUserData(activePersonId).then((data) => {
        const serverRows = data ? fromStorageFormat(data) : [];
        serverIdsRef.current = new Set(serverRows.map((row) => row.id));
        const rows = ensureTodayAndFillGaps(serverRows);
        lastSavedRef.current = snapshot(serverRows, serverIdsRef.current);
        dataRef.current = rows;
        startTransition(() => {
          setDirty(false);
          setState({ status: 'loaded', data: rows });
        });
      });
    };
    window.addEventListener(OUTBOX_FLUSHED_EVENT, onFlush);

    return () => window.removeEventListener(OUTBOX_FLUSHED_EVENT, onFlush);
  }, [activePersonId, dirty]);

  return (
    <DataContext.Provider
      value={{ dataSet, setDataSet, isLoading, dirty, saving, save }}
    >
      {children}
    </DataContext.Provider>
  );
};
