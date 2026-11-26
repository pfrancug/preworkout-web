import type {
  IActivityCategory,
  ICalendarEntry,
  IWorkoutSummary,
} from '@lib/api';

export interface IRow {
  id: number;
  date: Date;
  weight: number | null;
  source?: 'app' | 'health';
  healthWeight?: number | null;
  kcal: number | null;
  protein: number | null;
  fat: number | null;
  carbs: number | null;
  completed: boolean;
}

// FullCalendar event types

export type FCEventType = 'entry' | 'note' | 'workout';

export interface IFullCalendarEventMeta {
  type: FCEventType;
  /** The calendar entry (for 'entry' type events) */
  entry?: ICalendarEntry;
  /** Resolved category (for activity-type entries) */
  category?: IActivityCategory;
  /** Used by note events to carry the YYYY-MM-DD key */
  dateKey?: string;
  /** Logged workout (for 'workout' type events) */
  workout?: IWorkoutSummary;
  /** Formatted session length of a workout ("45 min") */
  durationLabel?: string;
}
