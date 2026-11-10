import type { IRow } from '@app-types/types';
import type { IRowData } from '@lib/api';
import type { ReactNode } from 'react';

import { loadUserData, saveUserData } from '@lib/api';
import { fromStorageFormat } from '@lib/data-format';
import { ensureTodayAndFillGaps } from '@lib/diary';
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

// Wrapper type to track loading state without separate setState
type DataState =
  | { status: 'loading' }
  | { status: 'loaded'; data: IRow[] | null };

export const DataProvider = ({ children }: { children: ReactNode }) => {
  const { activePersonId } = useActivePerson();
  const [state, setState] = useState<DataState>({ status: 'loading' });
  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const pendingSaveRef = useRef<IRow[] | null>(null);

  // Load data once on mount
  useEffect(() => {
    loadUserData(activePersonId)
      .then((data) => {
        startTransition(() => {
          const rows = data ? fromStorageFormat(data) : [];

          setState({
            status: 'loaded',
            data: ensureTodayAndFillGaps(rows),
          });
        });
      })
      .catch(() => {
        // Stay in loading state: never autosave a partial diary over the DB
        toast.error(
          'Failed to load data. Is the local API server running (npm run dev:server)?',
        );
      });
  }, [activePersonId]);

  const dataSet = state.status === 'loaded' ? state.data : null;
  const isLoading = state.status === 'loading';

  // State setter that also saves to the local API (debounced)
  const setDataSet = useCallback(
    (data: IRow[] | null | ((prev: IRow[] | null) => IRow[] | null)) => {
      setState((prevState) => {
        const currentData =
          prevState.status === 'loaded' ? prevState.data : null;
        const newData = typeof data === 'function' ? data(currentData) : data;

        // Store for pending save
        pendingSaveRef.current = newData;

        return { status: 'loaded', data: newData };
      });

      // Schedule debounced save (uses ref to get latest data)
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
      }
      saveTimeoutRef.current = setTimeout(() => {
        const dataToSave = pendingSaveRef.current;
        if (dataToSave) {
          saveUserData(activePersonId, toStorageFormat(dataToSave)).catch(
            () => {
              toast.error('Failed to save data.');
            },
          );
        }
      }, 500);
    },
    [activePersonId],
  );

  // Flush pending save on unmount to prevent data loss
  useEffect(() => {
    return () => {
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
      }

      const dataToSave = pendingSaveRef.current;
      if (dataToSave) {
        // Fire-and-forget: save pending data before unmount
        saveUserData(activePersonId, toStorageFormat(dataToSave)).catch(() => {
          // Can't show toast during unmount, fail silently
        });
        pendingSaveRef.current = null;
      }
    };
  }, [activePersonId]);

  return (
    <DataContext.Provider value={{ dataSet, setDataSet, isLoading }}>
      {children}
    </DataContext.Provider>
  );
};
