import type {
  IActivityCategory,
  ICalendarEntry,
} from '@firebase-config/database';
import type { User } from 'firebase/auth';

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
  user: User | null;
  categories: IActivityCategory[];
}

export const useCalendarHandlers = ({
  user,
  categories,
}: UseCalendarHandlersParams) => {
  const { t } = useTranslation();
  const noteTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const entryNoteTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map(),
  );
  const handleAddEntry = useCallback(
    async (entryData: Omit<ICalendarEntry, 'id'>, date: string) => {
      if (!user) {
        return;
      }
      try {
        await createCalendarEntry(user.uid, date, entryData);
      } catch {
        toast.error(t('common.saveError'));
      }
    },
    [user, t],
  );

  const handleDeleteEntry = useCallback(
    async (entryId: string, date: string) => {
      if (!user) {
        return;
      }
      try {
        await deleteCalendarEntry(user.uid, date, entryId);
      } catch {
        toast.error(t('common.saveError'));
      }
    },
    [user, t],
  );

  const handleUpdateEntryNote = useCallback(
    (entryId: string, date: string, value: string) => {
      if (!user) {
        return;
      }

      const existing = entryNoteTimersRef.current.get(entryId);
      if (existing) {
        clearTimeout(existing);
      }
      entryNoteTimersRef.current.set(
        entryId,
        setTimeout(async () => {
          try {
            await updateCalendarEntryNote(user.uid, date, entryId, value);
          } catch {
            toast.error(t('common.saveError'));
          } finally {
            entryNoteTimersRef.current.delete(entryId);
          }
        }, 500),
      );
    },
    [user, t],
  );

  const handleUpdateEntryTime = useCallback(
    async (
      entryId: string,
      date: string,
      time: string | null,
      timeEnd?: string | null,
    ) => {
      if (!user) {
        return;
      }

      try {
        await updateCalendarEntryTime(user.uid, date, entryId, time, timeEnd);
      } catch {
        toast.error(t('common.saveError'));
      }
    },
    [user, t],
  );

  const handleSaveNewCategory = useCallback(
    async (newCategory: IActivityCategory) => {
      if (!user) {
        return;
      }
      try {
        await saveActivityCategories(user.uid, [...categories, newCategory]);
      } catch {
        toast.error(t('common.saveError'));
      }
    },
    [user, categories, t],
  );

  const handleNoteChange = useCallback(
    (value: string, date: string) => {
      if (!user) {
        return;
      }
      if (noteTimerRef.current) {
        clearTimeout(noteTimerRef.current);
      }
      noteTimerRef.current = setTimeout(async () => {
        try {
          await saveCalendarNote(user.uid, date, value);
        } catch {
          toast.error(t('common.saveError'));
        }
      }, 500);
    },
    [user, t],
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
