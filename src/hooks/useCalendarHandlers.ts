import type {
  IActivityCategory,
  ICalendarEntry,
} from '@firebase-config/database';

import { OWNER_ID } from '@constants/owner';
import {
  createCalendarEntry,
  deleteCalendarEntry,
  saveActivityCategories,
  saveCalendarNote,
  updateCalendarEntryNote,
  updateCalendarEntryTime,
} from '@firebase-config/database';
import { useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

interface UseCalendarHandlersParams {
  categories: IActivityCategory[];
}

export const useCalendarHandlers = ({
  categories,
}: UseCalendarHandlersParams) => {
  const { t } = useTranslation();
  const noteTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const entryNoteTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map(),
  );
  const handleAddEntry = useCallback(
    async (entryData: Omit<ICalendarEntry, 'id'>, date: string) => {
      try {
        await createCalendarEntry(OWNER_ID, date, entryData);
      } catch {
        toast.error(t('common.saveError'));
      }
    },
    [t],
  );

  const handleDeleteEntry = useCallback(
    async (entryId: string, date: string) => {
      try {
        await deleteCalendarEntry(OWNER_ID, date, entryId);
      } catch {
        toast.error(t('common.saveError'));
      }
    },
    [t],
  );

  const handleUpdateEntryNote = useCallback(
    (entryId: string, date: string, value: string) => {
      const existing = entryNoteTimersRef.current.get(entryId);
      if (existing) {
        clearTimeout(existing);
      }
      entryNoteTimersRef.current.set(
        entryId,
        setTimeout(async () => {
          try {
            await updateCalendarEntryNote(OWNER_ID, date, entryId, value);
          } catch {
            toast.error(t('common.saveError'));
          } finally {
            entryNoteTimersRef.current.delete(entryId);
          }
        }, 500),
      );
    },
    [t],
  );

  const handleUpdateEntryTime = useCallback(
    async (
      entryId: string,
      date: string,
      time: string | null,
      timeEnd?: string | null,
    ) => {
      try {
        await updateCalendarEntryTime(OWNER_ID, date, entryId, time, timeEnd);
      } catch {
        toast.error(t('common.saveError'));
      }
    },
    [t],
  );

  const handleSaveNewCategory = useCallback(
    async (newCategory: IActivityCategory) => {
      try {
        await saveActivityCategories(OWNER_ID, [...categories, newCategory]);
      } catch {
        toast.error(t('common.saveError'));
      }
    },
    [categories, t],
  );

  const handleNoteChange = useCallback(
    (value: string, date: string) => {
      if (noteTimerRef.current) {
        clearTimeout(noteTimerRef.current);
      }
      noteTimerRef.current = setTimeout(async () => {
        try {
          await saveCalendarNote(OWNER_ID, date, value);
        } catch {
          toast.error(t('common.saveError'));
        }
      }, 500);
    },
    [t],
  );

  const clearTimers = useCallback(() => {
    if (noteTimerRef.current) {
      clearTimeout(noteTimerRef.current);
    }
    entryNoteTimersRef.current.forEach(clearTimeout);
    entryNoteTimersRef.current.clear();
  }, []);

  return {
    clearTimers,
    handleAddEntry,
    handleDeleteEntry,
    handleUpdateEntryNote,
    handleUpdateEntryTime,
    handleSaveNewCategory,
    handleNoteChange,
  };
};
