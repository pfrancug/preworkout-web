import type { GetModalEntriesParams } from './types';
import type { MapCalendarEventsParams } from './types';
import type { IFullCalendarEventMeta } from '@app-types/types';
import type { EventContentArg, EventInput } from '@fullcalendar/core';
import type { ICalendarEntry } from '@lib/api';

import { ActivityIcon } from '@components/ActivityIcon';
import { ACTIVITY_COLOR_MAP } from '@constants/activities';
import { MIDDLE_DOT } from '@constants/display';
import { Dumbbell, Pencil, StickyNote } from 'lucide-react';

export const mapCalendarEvents = ({
  calendarEntries,
  calendarNotes,
  categories,
  workouts,
  t,
}: MapCalendarEventsParams): EventInput[] => {
  const result: EventInput[] = [];

  // Calendar entries that a workout links to: shown once, as the workout
  const entryById = new Map<
    string,
    { dateKey: string; entry: ICalendarEntry }
  >();
  for (const [dateKey, dayMap] of Object.entries(calendarEntries ?? {})) {
    for (const entry of Object.values(dayMap)) {
      entryById.set(entry.id, { dateKey, entry });
    }
  }
  const mergedEntryIds = new Set(
    workouts
      .map((w) => w.calendarEntryId)
      .filter((id): id is string => !!id && entryById.has(id)),
  );

  // Activity entries
  for (const [dateKey, dayMap] of Object.entries(calendarEntries ?? {})) {
    for (const entry of Object.values(dayMap)) {
      if (mergedEntryIds.has(entry.id)) {
        continue;
      }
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

  // Logged workouts (derived from the workout log, never stored as entries)
  for (const workout of workouts) {
    const linked = workout.calendarEntryId
      ? entryById.get(workout.calendarEntryId)
      : undefined;
    const entry = linked?.entry;
    const category = categories.find(
      (c) =>
        c.id === workout.categoryId ||
        (!workout.categoryId &&
          entry?.type === 'activity' &&
          c.id === entry.activityId),
    );
    const dateKey = linked?.dateKey ?? workout.date;
    const title =
      workout.title ||
      category?.name ||
      entry?.name ||
      t('training.workouts.untitled');

    result.push({
      id: `workout-${workout.id}`,
      title,
      start: entry?.time ? `${dateKey}T${entry.time}:00` : dateKey,
      end:
        entry?.time && entry.timeEnd
          ? `${dateKey}T${entry.timeEnd}:00`
          : undefined,
      allDay: !entry?.time,
      classNames: ['fc-workout-event'],
      backgroundColor: 'color-mix(in srgb, var(--primary) 16%, transparent)',
      borderColor: 'var(--primary)',
      textColor: 'var(--primary)',
      extendedProps: {
        type: 'workout',
        workout,
        durationLabel:
          workout.durationMin !== null
            ? `${workout.durationMin} ${t('training.units.min')}`
            : undefined,
        entry,
        category,
      } as IFullCalendarEventMeta,
    });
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

  if (meta.type === 'workout') {
    const duration = meta.durationLabel;

    return (
      <div className={'flex items-center gap-1 overflow-hidden px-1'}>
        <Dumbbell className={'h-3.5 w-3.5 shrink-0 text-primary'} />
        <span className={'truncate text-xs leading-none font-semibold'}>
          {arg.event.title}
        </span>
        {duration && (
          <span className={'shrink-0 text-[10px] leading-none opacity-80'}>
            {`${MIDDLE_DOT} ${duration}`}
          </span>
        )}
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
