import type { ModalView, TimePreset } from './calendar/types';
import type { FullCalendarViewProps } from './types';
import type { IFullCalendarEventMeta } from '@app-types/types';
import type {
  CalendarApi,
  DateSelectArg,
  EventClickArg,
} from '@fullcalendar/core';
import type { DateClickArg } from '@fullcalendar/interaction';

import { useSettings } from '@contexts/useSettings';
import plLocale from '@fullcalendar/core/locales/pl';
import dayGridPlugin from '@fullcalendar/daygrid';
import interactionPlugin from '@fullcalendar/interaction';
import listPlugin from '@fullcalendar/list';
import FullCalendar from '@fullcalendar/react';
import timeGridPlugin from '@fullcalendar/timegrid';
import { useCalendarData } from '@hooks/useCalendarData';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';

import { ActivityNoteModal } from './ActivityNoteModal';
import {
  getModalEntries,
  mapCalendarEvents,
  renderEventContent,
} from './calendar/calendarEventHelpers';

const formatDateKey = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

// Below the sm breakpoint the month/week grids squeeze event chips; the
// list view stays readable, so narrow screens start (and switch) to it.
const NARROW_CALENDAR_QUERY = '(max-width: 639px)';

export const FullCalendarView = ({
  userId: propUserId,
  readOnly = false,
}: FullCalendarViewProps) => {
  const { t, i18n } = useTranslation();
  const { preferences } = useSettings();
  const navigate = useNavigate();

  const {
    calendarEntries,
    calendarNotes,
    categories,
    workouts,
    pickableCategories,
    displayCategories,
    recentActivityIds,
    clearTimers,
    handleAddEntry,
    handleDeleteEntry,
    handleUpdateEntryNote,
    handleUpdateEntryTime,
    handleSaveNewCategory,
    handleNoteChange,
  } = useCalendarData({
    userId: propUserId,
  });

  const [modalView, setModalView] = useState<ModalView | null>(null);
  const calendarApiRef = useRef<CalendarApi | null>(null);

  // Clear pending note saves when selected date changes or component unmounts
  useEffect(() => {
    return clearTimers;
  }, [modalView?.date, clearTimers]);

  // ── Event mapping ──────────────────────────────────────────────────────────

  const events = useMemo(
    () =>
      mapCalendarEvents({
        calendarEntries,
        calendarNotes,
        categories,
        workouts,
        t,
      }),
    [calendarEntries, calendarNotes, categories, workouts, t],
  );

  // ── Handlers ──────────────────────────────────────────────────────────────

  const handleDateClick = useCallback((arg: DateClickArg) => {
    const date = formatDateKey(arg.date);
    if (arg.allDay) {
      setModalView({ view: 'day', date });
    } else {
      const hh = String(arg.date.getHours()).padStart(2, '0');
      const mm = String(arg.date.getMinutes()).padStart(2, '0');
      const endDate = new Date(arg.date.getTime() + 60 * 60 * 1000);
      const ehh = String(endDate.getHours()).padStart(2, '0');
      const emm = String(endDate.getMinutes()).padStart(2, '0');
      setModalView({
        view: 'day',
        date,
        timePreset: {
          startStr: `${date}T${hh}:${mm}:00`,
          endStr: `${date}T${ehh}:${emm}:00`,
          allDay: false,
        },
      });
    }
  }, []);

  const handleEventClick = useCallback(
    (arg: EventClickArg) => {
      // Close the "+N more" popover when clicking an event inside it
      arg.el
        .closest('.fc-popover')
        ?.querySelector<HTMLButtonElement>('.fc-popover-close')
        ?.click();

      const meta = arg.event.extendedProps as IFullCalendarEventMeta;
      if (meta.type === 'workout' && meta.workout) {
        if (readOnly) {
          setModalView({ view: 'day', date: meta.workout.date });
        } else {
          navigate(`/workouts/${meta.workout.id}`);
        }
      } else if (meta.type === 'entry' && arg.event.start) {
        const date = formatDateKey(arg.event.start);
        const entryId = meta.entry?.id;
        if (readOnly) {
          setModalView({ view: 'day', date });
        } else if (entryId) {
          setModalView({ view: 'event', date, entryId });
        } else {
          setModalView({ view: 'day', date });
        }
      } else if (meta.type === 'note') {
        if (readOnly) {
          const date = arg.event.start ? formatDateKey(arg.event.start) : null;
          if (date) {
            setModalView({ view: 'day', date });
          }
        } else {
          const dateKey =
            (meta.dateKey as string | undefined) ??
            (arg.event.start ? formatDateKey(arg.event.start) : null);
          if (dateKey) {
            setModalView({ view: 'note', date: dateKey });
          }
        }
      }
    },
    [navigate, readOnly],
  );

  const handleSelect = useCallback(
    (arg: DateSelectArg) => {
      const date = formatDateKey(arg.start);
      const timePreset: TimePreset = {
        startStr: arg.startStr,
        endStr: arg.endStr,
        allDay: arg.allDay,
      };
      if (!readOnly) {
        setModalView({ view: 'add', date, timePreset });
      }
    },
    [readOnly],
  );

  // ── Derived modal state ───────────────────────────────────────────────────

  const modalDate = modalView?.date ?? null;

  const modalEntries = useMemo(
    () =>
      getModalEntries({
        date: modalDate,
        calendarEntries,
      }),
    [modalDate, calendarEntries],
  );

  const modalNote = useMemo(
    () => (modalDate ? (calendarNotes?.[modalDate] ?? '') : ''),
    [modalDate, calendarNotes],
  );

  const preferenceView =
    preferences.defaultCalendarView === 'week'
      ? 'timeGridWeek'
      : 'dayGridMonth';
  const initialView = window.matchMedia(NARROW_CALENDAR_QUERY).matches
    ? 'listWeek'
    : preferenceView;

  // Crossing the narrow breakpoint switches views (list on phones, the
  // preferred grid on wider screens); manual toolbar switches between
  // crossings are left alone.
  useEffect(() => {
    const media = window.matchMedia(NARROW_CALENDAR_QUERY);
    const onChange = () => {
      calendarApiRef.current?.changeView(
        media.matches ? 'listWeek' : preferenceView,
      );
    };
    media.addEventListener('change', onChange);

    return () => media.removeEventListener('change', onChange);
  }, [preferenceView]);

  return (
    <>
      <div
        className={
          'rounded-xl border border-border bg-card p-4 shadow-xs sm:p-6'
        }
      >
        <FullCalendar
          nowIndicator
          dateClick={handleDateClick}
          dayMaxEvents={3}
          eventClick={handleEventClick}
          eventContent={renderEventContent}
          events={events}
          firstDay={1}
          height={'auto'}
          initialView={initialView}
          locale={i18n.language}
          locales={[plLocale]}
          select={handleSelect}
          selectable={!readOnly}
          headerToolbar={{
            left: 'prev,next today',
            center: 'title',
            right: 'dayGridMonth,timeGridWeek,listWeek',
          }}
          plugins={[
            dayGridPlugin,
            timeGridPlugin,
            interactionPlugin,
            listPlugin,
          ]}
          ref={(instance) => {
            calendarApiRef.current = instance?.getApi() ?? null;
          }}
          selectAllow={(info) =>
            info.start.toDateString() === info.end.toDateString() ||
            (info.allDay &&
              info.end.getTime() - info.start.getTime() <= 86400000)
          }
        />
      </div>

      {modalView && (
        <ActivityNoteModal
          categories={displayCategories}
          entries={modalEntries}
          modalView={modalView}
          note={modalNote}
          onAddEntry={(entryData) => handleAddEntry(entryData, modalView.date)}
          onClose={() => setModalView(null)}
          onDeleteEntry={handleDeleteEntry}
          onNavigate={setModalView}
          onNoteChange={(value) => handleNoteChange(value, modalView.date)}
          onSaveNewCategory={handleSaveNewCategory}
          onUpdateEntryNote={handleUpdateEntryNote}
          onUpdateEntryTime={handleUpdateEntryTime}
          pickableCategories={pickableCategories}
          readOnly={readOnly}
          recentActivityIds={recentActivityIds}
        />
      )}
    </>
  );
};
