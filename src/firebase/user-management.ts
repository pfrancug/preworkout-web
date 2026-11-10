import type { IAllUserData, ICalendarEntries } from './types';

import { get, ref, remove, set } from 'firebase/database';

import {
  getActivityCategoriesRef,
  loadActivityCategories,
  saveActivityCategories,
} from './activity-categories';
import {
  getUserCalendarEntriesRef,
  getUserCalendarNotesRef,
  loadCalendarNotes,
} from './calendar';
import { database } from './db';
import { getUserDataRef, loadUserData, saveUserData } from './diary';
import { getUserLimitsRef, loadMessageLimitConfig } from './message-limits';
import {
  getUserMessagesRef,
  loadUserMessages,
  saveUserMessages,
} from './messages';
import {
  getUserPreferencesRef,
  getUserSettingsRef,
  loadUserPreferences,
  loadUserSettings,
  saveUserPreferences,
  saveUserSettings,
} from './settings';

/**
 * Deletes all user data from the database.
 *
 * GDPR Compliance Note (Option A — Anonymize shared data):
 * - Deletes all personal data (settings, diary, calendar, preferences, etc.)
 * - Removes PII fields from userDirectory (email, displayName, lastLogin)
 * - Retains userDirectory/{uid}/messageSends for anonymized analytics (GDPR Article 89)
 * - Once Firebase Auth account is deleted, userId becomes a pseudonymous
 *   identifier that cannot be linked back to the individual
 */
export const deleteAllUserData = async (userId: string): Promise<void> => {
  // 1. Delete all personal user data
  await Promise.all([
    remove(getUserSettingsRef(userId)),
    remove(getUserPreferencesRef(userId)),
    remove(getUserMessagesRef(userId)),
    remove(getUserDataRef(userId)),
    remove(getUserLimitsRef(userId)),
    remove(getUserCalendarEntriesRef(userId)),
    remove(getUserCalendarNotesRef(userId)),
    remove(getActivityCategoriesRef(userId)),
    // Remove PII fields from userDirectory, keep analytics (messageSends)
    remove(ref(database, `userDirectory/${userId}/email`)),
    remove(ref(database, `userDirectory/${userId}/displayName`)),
    remove(ref(database, `userDirectory/${userId}/lastLogin`)),
  ]);
};

export const importAllUserData = async (
  userId: string,
  data: IAllUserData,
): Promise<void> => {
  const promises: Promise<void>[] = [];

  if (data.settings) {
    promises.push(saveUserSettings(userId, data.settings));
  }
  if (data.preferences) {
    promises.push(saveUserPreferences(userId, data.preferences));
  }
  if (data.messages) {
    promises.push(saveUserMessages(userId, data.messages));
  }
  if (data.data) {
    promises.push(saveUserData(userId, data.data));
  }
  if (data.limits) {
    promises.push(set(getUserLimitsRef(userId), { mode: data.limits.mode }));
  }
  if (data.calendarEntries) {
    promises.push(set(getUserCalendarEntriesRef(userId), data.calendarEntries));
  }
  if (data.calendarNotes) {
    promises.push(set(getUserCalendarNotesRef(userId), data.calendarNotes));
  }
  if (data.activityCategories) {
    promises.push(saveActivityCategories(userId, data.activityCategories));
  }
  await Promise.all(promises);
};

// NOTE: loadAllUserData only reads calendarEntries.
export const loadAllUserData = async (
  userId: string,
): Promise<IAllUserData> => {
  const [
    settings,
    preferences,
    messages,
    data,
    limits,
    calendarEntriesSnap,
    calendarNotes,
    activityCategories,
  ] = await Promise.all([
    loadUserSettings(userId),
    loadUserPreferences(userId),
    loadUserMessages(userId),
    loadUserData(userId),
    loadMessageLimitConfig(userId),
    get(getUserCalendarEntriesRef(userId)),
    loadCalendarNotes(userId),
    loadActivityCategories(userId),
  ]);

  return {
    settings,
    preferences,
    messages,
    data,
    limits,
    calendarEntries: calendarEntriesSnap.exists()
      ? (calendarEntriesSnap.val() as ICalendarEntries)
      : null,
    calendarNotes,
    activityCategories,
  };
};
