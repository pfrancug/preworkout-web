import type { GetModalEntriesParams } from './types';
import type {
  ICalendarEntries,
  ICalendarEntry,
} from '@firebase-config/database';

import { describe, expect, it, vi } from 'vitest';

import { getModalEntries, mapCalendarEvents } from './calendarEventHelpers';

const makeEntry = (
  overrides: Partial<ICalendarEntry> = {},
): ICalendarEntry => ({
  id: 'e1',
  type: 'activity',
  activityId: 'cat-1',
  time: null,
  ...overrides,
});

describe('getModalEntries', () => {
  const baseParams: GetModalEntriesParams = {
    date: '2025-01-15',
    calendarEntries: null,
  };

  it('returns empty array when date is null', () => {
    expect(getModalEntries({ ...baseParams, date: null })).toEqual([]);
  });

  it('returns empty array when no entries exist for the date', () => {
    expect(getModalEntries(baseParams)).toEqual([]);
  });

  it('returns entries from calendarEntries for the given date', () => {
    const entry = makeEntry();
    const calendarEntries: ICalendarEntries = {
      '2025-01-15': { e1: entry },
    };
    const result = getModalEntries({ ...baseParams, calendarEntries });

    expect(result).toEqual([entry]);
  });

  it('ignores entries from other dates', () => {
    const calendarEntries: ICalendarEntries = {
      '2025-01-16': { e1: makeEntry() },
    };
    const result = getModalEntries({ ...baseParams, calendarEntries });

    expect(result).toEqual([]);
  });
});

describe('mapCalendarEvents', () => {
  const t = vi.fn((key: string) => key) as unknown as Parameters<
    typeof mapCalendarEvents
  >[0]['t'];

  const entries: ICalendarEntries = {
    '2025-01-15': {
      e1: { id: 'e1', type: 'activity', activityId: 'running', time: null },
    },
  };

  const notes = { '2025-01-15': 'Great workout!' };

  it('returns activities and notes', () => {
    const events = mapCalendarEvents({
      calendarEntries: entries,
      calendarNotes: notes,
      categories: [
        { id: 'running', icon: 'run', name: 'Running', color: 'green' },
      ],
      t,
    });

    // Should have: 1 entry + 1 note = 2
    expect(events).toHaveLength(2);
    const ids = events.map((e) => e.id);

    expect(ids).toContain('entry-2025-01-15-e1');
    expect(ids).toContain('note-2025-01-15');
  });

  it('returns empty array when everything is null/empty', () => {
    const events = mapCalendarEvents({
      calendarEntries: null,
      calendarNotes: null,
      categories: [],
      t,
    });

    expect(events).toEqual([]);
  });
});
