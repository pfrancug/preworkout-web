import type { UseCalendarDataOptions } from './types';
import type {
  IActivityCategory,
  ICalendarEntries,
  ICalendarNotes,
} from '@firebase-config/database';

import { DEFAULT_CATEGORIES } from '@constants/activities';
import { useAuth } from '@contexts/useAuth';
import {
  subscribeToActivityCategories,
  subscribeToCalendarEntries,
  subscribeToCalendarNotes,
} from '@firebase-config/database';
import { useEffect, useMemo, useState } from 'react';

import { useCalendarHandlers } from './useCalendarHandlers';

export const useCalendarData = ({
  userId: propUserId,
}: UseCalendarDataOptions) => {
  const { user } = useAuth();

  const [calendarEntries, setCalendarEntries] =
    useState<ICalendarEntries | null>(null);
  const [calendarNotes, setCalendarNotes] = useState<ICalendarNotes | null>(
    null,
  );
  const [categories, setCategories] = useState<IActivityCategory[]>([]);
  const targetUserId = propUserId || user?.uid;
  // Calendar data subscriptions
  useEffect(() => {
    if (!targetUserId) {
      return;
    }
    const unsubs: (() => void)[] = [];

    unsubs.push(subscribeToCalendarEntries(targetUserId, setCalendarEntries));
    unsubs.push(subscribeToCalendarNotes(targetUserId, setCalendarNotes));
    unsubs.push(
      subscribeToActivityCategories(
        targetUserId,
        setCategories,
        DEFAULT_CATEGORIES,
      ),
    );

    return () => {
      unsubs.forEach((unsub) => unsub());
    };
  }, [targetUserId]);

  // Categories available for adding new entries (strip archived)
  const pickableCategories = useMemo(
    () => categories.filter((c) => !c.archived),
    [categories],
  );

  // All displayable categories for the modal event list
  const displayCategories = useMemo(
    () => categories.filter((c) => !c.archived),
    [categories],
  );

  // Recent activity IDs (sorted by most recently used across all dates)
  const recentActivityIds = useMemo((): string[] => {
    if (!calendarEntries) {
      return [];
    }
    const seen = new Set<string>();
    const result: string[] = [];
    const dates = Object.keys(calendarEntries).sort().reverse();
    for (const d of dates) {
      for (const entry of Object.values(calendarEntries[d])) {
        if (
          entry.type === 'activity' &&
          entry.activityId &&
          !seen.has(entry.activityId)
        ) {
          seen.add(entry.activityId);
          result.push(entry.activityId);
        }
      }
    }

    return result;
  }, [calendarEntries]);

  const handlers = useCalendarHandlers({
    user,
    categories,
  });

  return {
    calendarEntries,
    calendarNotes,
    categories,
    targetUserId,
    pickableCategories,
    displayCategories,
    recentActivityIds,
    ...handlers,
  };
};
