import type { GetModalEntriesParams } from './types';
import type { MapCalendarEventsParams } from './types';
import type { IFullCalendarEventMeta } from '@app-types/types';
import type { ICalendarEntry } from '@firebase-config/database';
import type { EventContentArg, EventInput } from '@fullcalendar/core';

import { ActivityIcon } from '@components/ActivityIcon';
import { ACTIVITY_COLOR_MAP } from '@constants/activities';
import { Pencil, StickyNote } from 'lucide-react';

export const mapCalendarEvents = ({
  calendarEntries,
  calendarNotes,
  categories,
  t,
}: MapCalendarEventsParams): EventInput[] => {
  const result: EventInput[] = [];

  // Activity entries
  for (const [dateKey, dayMap] of Object.entries(calendarEntries ?? {})) {
    for (const entry of Object.values(dayMap)) {
      const category =
        entry.type === 'activity'
          ? categories.find((c) => c.id === entry.activityId)
          : undefined;
      const color = category
        ? (ACTIVITY_COLOR_MAP[category.color] ?? '#888')
        : entry.color
          ? (ACTIVITY_COLOR_MAP[entry.color] ?? '#94a3b8')
          : '#94a3b8';
      const title =
        entry.type === 'activity'
          ? (category?.name ??
            entry.activityId ??
            t('calendar.fallbackActivityTitle'))
          : (entry.name ?? t('calendar.fallbackCustomTitle'));

      result.push({
        id: `entry-${dateKey}-${entry.id}`,
        title,
        start: entry.time ? `${dateKey}T${entry.time}:00` : dateKey,
        end: entry.timeEnd ? `${dateKey}T${entry.timeEnd}:00` : undefined,
        allDay: !entry.time,
        backgroundColor: `${color}26`,
        borderColor: color,
        textColor: color,
        extendedProps: {
          type: 'entry',
          entry,
          category,
        } as IFullCalendarEventMeta,
      });
    }
  }

  // Day note events
  for (const [dateKey, noteText] of Object.entries(calendarNotes ?? {})) {
    if (!noteText) {
      continue;
    }
    result.push({
      id: `note-${dateKey}`,
      title: noteText,
      start: dateKey,
      allDay: true,
      backgroundColor: '#6b72800f',
      borderColor: '#6b728060',
      textColor: '#6b7280',
      extendedProps: {
        type: 'note',
        dateKey,
      } as IFullCalendarEventMeta,
    });
  }

  return result;
};

// ── Custom event renderer ────────────────────────────────────────────────────

export const renderEventContent = (arg: EventContentArg) => {
  const meta = arg.event.extendedProps as IFullCalendarEventMeta;

  if (meta.type === 'entry') {
    const entry = meta.entry;
    const category = meta.category;
    const color = category
      ? (ACTIVITY_COLOR_MAP[category.color] ?? '#888')
      : entry?.color
        ? (ACTIVITY_COLOR_MAP[entry.color] ?? '#94a3b8')
        : '#94a3b8';

    return (
      <div className={'flex items-center gap-1 overflow-hidden px-1'}>
        {entry?.type === 'activity' && category ? (
          <ActivityIcon
            className={'h-3.5 w-3.5 shrink-0'}
            iconId={category.icon}
            style={{ color }}
          />
        ) : entry?.icon ? (
          <ActivityIcon
            className={'h-3.5 w-3.5 shrink-0'}
            iconId={entry.icon}
            style={{ color }}
          />
        ) : (
          <Pencil className={'h-3.5 w-3.5 shrink-0'} style={{ color }} />
        )}
        <span className={'truncate text-xs leading-none'}>
          {arg.event.title}
        </span>
      </div>
    );
  }

  if (meta.type === 'note') {
    return (
      <div className={'flex items-center gap-1 overflow-hidden px-1'}>
        <StickyNote
          className={'h-3.5 w-3.5 shrink-0'}
          style={{ color: '#6b7280' }}
        />
        <span className={'truncate text-xs leading-none'}>
          {arg.event.title}
        </span>
      </div>
    );
  }

  return (
    <div className={'overflow-hidden px-1 text-xs'}>{arg.event.title}</div>
  );
};

// ── Modal entries helpers ────────────────────────────────────────────────────

export const getModalEntries = ({
  date,
  calendarEntries,
}: GetModalEntriesParams): ICalendarEntry[] => {
  if (!date) {
    return [];
  }

  return calendarEntries?.[date] ? Object.values(calendarEntries[date]) : [];
};
