import type { IActivityCategory, ICalendarEntry } from '@lib/api';

import {
  createCalendarEntry,
  deleteCalendarEntry,
  saveActivityCategories,
  saveCalendarNote,
  updateCalendarEntryNote,
  updateCalendarEntryTime,
} from '@lib/api';
import { useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

interface UseCalendarHandlersParams {
  /** Person whose calendar is edited */
  personId: string;
  categories: IActivityCategory[];
}

export const useCalendarHandlers = ({
  personId,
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
        await createCalendarEntry(personId, date, entryData);
      } catch {
        toast.error(t('common.saveError'));
      }
    },
    [personId, t],
  );

  const handleDeleteEntry = useCallback(
    async (entryId: string, date: string) => {
      try {
        await deleteCalendarEntry(personId, date, entryId);
      } catch {
        toast.error(t('common.saveError'));
      }
    },
    [personId, t],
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
            await updateCalendarEntryNote(personId, date, entryId, value);
          } catch {
            toast.error(t('common.saveError'));
          } finally {
            entryNoteTimersRef.current.delete(entryId);
          }
        }, 500),
      );
    },
    [personId, t],
  );

  const handleUpdateEntryTime = useCallback(
    async (
      entryId: string,
      date: string,
      time: string | null,
      timeEnd?: string | null,
    ) => {
      try {
        await updateCalendarEntryTime(personId, date, entryId, time, timeEnd);
      } catch {
        toast.error(t('common.saveError'));
      }
    },
    [personId, t],
  );

  const handleSaveNewCategory = useCallback(
    async (newCategory: IActivityCategory) => {
      try {
        await saveActivityCategories(personId, [...categories, newCategory]);
      } catch {
        toast.error(t('common.saveError'));
      }
    },
    [personId, categories, t],
  );

  const handleNoteChange = useCallback(
    (value: string, date: string) => {
      if (noteTimerRef.current) {
        clearTimeout(noteTimerRef.current);
      }
      noteTimerRef.current = setTimeout(async () => {
        try {
          await saveCalendarNote(personId, date, value);
        } catch {
          toast.error(t('common.saveError'));
        }
      }, 500);
    },
    [personId, t],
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
