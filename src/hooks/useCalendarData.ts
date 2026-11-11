import type { UseCalendarDataOptions } from './types';
import type {
  IActivityCategory,
  ICalendarEntries,
  ICalendarNotes,
  IWorkoutSummary,
} from '@lib/api';

import { DEFAULT_CATEGORIES } from '@constants/activities';
import { useActivePerson } from '@contexts/useActivePerson';
import {
  subscribeToActivityCategories,
  subscribeToCalendarEntries,
  subscribeToCalendarNotes,
  subscribeToWorkouts,
} from '@lib/api';
import { useEffect, useMemo, useState } from 'react';

import { useCalendarHandlers } from './useCalendarHandlers';

export const useCalendarData = ({
  userId: propUserId,
}: UseCalendarDataOptions) => {
  const [calendarEntries, setCalendarEntries] =
    useState<ICalendarEntries | null>(null);
  const [calendarNotes, setCalendarNotes] = useState<ICalendarNotes | null>(
    null,
  );
  const [categories, setCategories] = useState<IActivityCategory[]>([]);
  const [workouts, setWorkouts] = useState<IWorkoutSummary[]>([]);
  const { activePersonId } = useActivePerson();
  const targetUserId = propUserId || activePersonId;

  // Calendar data subscriptions
  useEffect(() => {
    const unsubs: (() => void)[] = [];

    unsubs.push(subscribeToCalendarEntries(targetUserId, setCalendarEntries));
    unsubs.push(subscribeToCalendarNotes(targetUserId, setCalendarNotes));
    // Workouts are calendar events too (derived from the workout log)
    unsubs.push(subscribeToWorkouts(targetUserId, setWorkouts));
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
    personId: targetUserId,
    categories,
  });

  return {
    calendarEntries,
    calendarNotes,
    categories,
    workouts,
    targetUserId,
    pickableCategories,
    displayCategories,
    recentActivityIds,
    ...handlers,
  };
};
