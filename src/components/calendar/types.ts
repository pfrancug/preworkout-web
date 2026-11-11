import type {
  IActivityCategory,
  ICalendarEntries,
  ICalendarEntry,
  ICalendarNotes,
  IWorkoutSummary,
} from '@lib/api';
import type { TFunction } from 'i18next';

export interface TimePreset {
  startStr: string;
  endStr: string;
  allDay: boolean;
}

export type ModalView =
  | { view: 'day'; date: string; timePreset?: TimePreset | null }
  | { view: 'event'; date: string; entryId: string }
  | { view: 'add'; date: string; timePreset: TimePreset | null }
  | { view: 'note'; date: string };

export interface AddViewProps {
  date: string;
  timePreset: TimePreset | null;
  categories: IActivityCategory[];
  recentActivityIds: string[];
  onBack: () => void;
  onAddEntry: (entry: Omit<ICalendarEntry, 'id'>) => Promise<void>;
  onSaveNewCategory: (category: IActivityCategory) => Promise<void>;
}

export interface MapCalendarEventsParams {
  calendarEntries: ICalendarEntries | null;
  calendarNotes: ICalendarNotes | null;
  categories: IActivityCategory[];
  workouts: IWorkoutSummary[];
  t: TFunction;
}

export interface DayViewProps {
  date: string;
  categories: IActivityCategory[];
  entries: ICalendarEntry[];
  note: string;
  readOnly?: boolean;
  onNavigateToEvent: (entryId: string) => void;
  onNavigateToAdd: () => void;
  onNavigateToNote: () => void;
}

export interface EventViewProps {
  date: string;
  entry: ICalendarEntry;
  categories: IActivityCategory[];
  onBack: () => void;
  onDelete: () => void;
  onUpdateNote: (note: string) => void;
  onUpdateTime: (time: string | null, timeEnd?: string | null) => void;
}

export interface NoteViewProps {
  note: string;
  onBack: () => void;
  onNoteChange: (value: string) => void;
}

export interface GetModalEntriesParams {
  date: string | null;
  calendarEntries: ICalendarEntries | null;
}
