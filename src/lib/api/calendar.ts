import type { ICalendarEntries, ICalendarEntry, ICalendarNotes } from './types';

import { sendOrEnqueue } from '@lib/outbox/outbox';

import { invalidateAnalytics } from './analytics';
import { personPath, request } from './http';
import { invalidateResource, subscribeResource } from './store';

const entriesKey = (personId: string) => `calendarEntries:${personId}`;
const notesKey = (personId: string) => `calendarNotes:${personId}`;

// Calendar notes

export const loadCalendarNotes = (personId: string): Promise<ICalendarNotes> =>
  request<ICalendarNotes>('GET', `${personPath(personId)}/calendar/notes`);

/** Saves a day note; an empty note deletes it. */
export const saveCalendarNote = async (
  personId: string,
  date: string,
  note: string,
): Promise<void> => {
  const path = `${personPath(personId)}/calendar/notes/${encodeURIComponent(date)}`;
  await sendOrEnqueue(() => request('PUT', path, { note }), {
    kind: 'calendar-note',
    personId,
    key: date,
    method: 'PUT',
    path,
    body: { note },
  });
  await invalidateResource(notesKey(personId));
};

export const subscribeToCalendarNotes = (
  personId: string,
  callback: (data: ICalendarNotes | null) => void,
): (() => void) =>
  subscribeResource(
    notesKey(personId),
    () => loadCalendarNotes(personId),
    callback,
  );

// Calendar entries

export const loadCalendarEntries = (
  personId: string,
): Promise<ICalendarEntries> =>
  request<ICalendarEntries>('GET', `${personPath(personId)}/calendar/entries`);

export const createCalendarEntry = async (
  personId: string,
  date: string,
  entryData: Omit<ICalendarEntry, 'id'>,
): Promise<ICalendarEntry> => {
  const entry = await request<ICalendarEntry>(
    'POST',
    `${personPath(personId)}/calendar/entries`,
    { date, entry: entryData },
  );
  await invalidateResource(entriesKey(personId));
  await invalidateAnalytics(personId);

  return entry;
};

const entryPath = (personId: string, entryId: string) =>
  `${personPath(personId)}/calendar/entries/${encodeURIComponent(entryId)}`;

/** `date` is kept for call-site compatibility; entry ids are unique per person. */
export const deleteCalendarEntry = async (
  personId: string,
  _date: string,
  entryId: string,
): Promise<void> => {
  await request('DELETE', entryPath(personId, entryId));
  await invalidateResource(entriesKey(personId));
  // A linked workout is shown as its own event again
  await invalidateResource(`workouts:${personId}`);
  await invalidateAnalytics(personId);
};

export const updateCalendarEntryNote = async (
  personId: string,
  _date: string,
  entryId: string,
  note: string,
): Promise<void> => {
  const path = entryPath(personId, entryId);
  await sendOrEnqueue(() => request('PATCH', path, { note }), {
    kind: 'calendar-entry-note',
    personId,
    key: entryId,
    method: 'PATCH',
    path,
    body: { note },
  });
  await invalidateResource(entriesKey(personId));
  await invalidateAnalytics(personId);
};

export const updateCalendarEntryTime = async (
  personId: string,
  _date: string,
  entryId: string,
  time: string | null,
  timeEnd?: string | null,
): Promise<void> => {
  await request('PATCH', entryPath(personId, entryId), {
    time,
    ...(timeEnd !== undefined ? { timeEnd } : {}),
  });
  await invalidateResource(entriesKey(personId));
  await invalidateAnalytics(personId);
};

export const subscribeToCalendarEntries = (
  personId: string,
  callback: (data: ICalendarEntries | null) => void,
): (() => void) =>
  subscribeResource(
    entriesKey(personId),
    () => loadCalendarEntries(personId),
    callback,
  );
