import type {
  IActivityCategory,
  ICalendarEntry,
} from '@firebase-config/database';

export interface IRow {
  id: number;
  date: Date;
  weight: number | null;
  kcal: number | null;
  protein: number | null;
  fat: number | null;
  carbs: number | null;
  completed: boolean;
}

// FullCalendar event types

export type FCEventType = 'entry' | 'note';

export interface IFullCalendarEventMeta {
  type: FCEventType;
  /** The calendar entry (for 'entry' type events) */
  entry?: ICalendarEntry;
  /** Resolved category (for activity-type entries) */
  category?: IActivityCategory;
  /** Used by note events to carry the YYYY-MM-DD key */
  dateKey?: string;
}
