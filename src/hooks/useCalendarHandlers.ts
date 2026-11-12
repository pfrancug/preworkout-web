import type { IActivityCategory, ICalendarEntry } from '@lib/api';

import {
  createCalendarEntry,
  deleteCalendarEntry,
  saveActivityCategories,
  saveCalendarNote,
  updateCalendarEntryNote,
  updateCalendarEntryTime,
} from '@lib/api';
import { isQueuedSave } from '@lib/outbox/outbox';
import { useCallback } from 'react';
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
      void updateCalendarEntryNote(personId, date, entryId, value).catch(
        (error: unknown) => {
          if (!isQueuedSave(error)) {
            toast.error(t('common.saveError'));
          }
        },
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
      void saveCalendarNote(personId, date, value).catch((error: unknown) => {
        if (!isQueuedSave(error)) {
          toast.error(t('common.saveError'));
        }
      });
    },
    [personId, t],
  );

  const clearTimers = useCallback(() => {
    // Notes are saved only on an explicit action; nothing to flush.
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
