/**
 * Data shapes shared by the frontend (src/) and the local API server (server/).
 * Pure types only — no runtime code, no path aliases.
 */
import type { ExerciseDataset } from './exerciseTokens.ts';
import type { IProposedTrainingPlan } from './training.ts';

export interface IUserSettings {
  name: string;
  /** Optional family name. */
  lastName: string;
  /** Computed from `birthDate` (legacy stored age as a fallback); read-only for clients. */
  age: string;
  /** ISO yyyy-mm-dd, or null when not set. */
  birthDate: string | null;
  height: string;
  sex: 'male' | 'female' | '';
  avatarUrl?: string;
  /** TDEE activity factor, or null when not set. */
  activity: number | null;
  /** Current calculator weight (kg), or empty. Diary keeps the history. */
  weight: string;
  /** Exercise collections (datasets) selected in exercise pickers; empty or unset = all. */
  exerciseCollections?: ExerciseDataset[];
}

/** A profile of one account (`isOwner` = the account's own profile; the original owner's is `id = 'owner'`). */
export interface IPerson extends IUserSettings {
  id: string;
  isOwner: boolean;
  createdAt: string;
}

/** Profile fields accepted when creating / editing a person. */
export type IPersonInput = Partial<Omit<IUserSettings, 'avatarUrl'>>;

export interface IUserPreferences {
  sidebarOpen: boolean;
  chatPanelOpen: boolean;
  language: string;
  defaultCalendarView: 'month' | 'week';
  /** AI chat provider: xAI Grok or a local Ollama model (global) */
  aiProvider: 'xai' | 'local';
}

export interface IActivityCategory {
  id: string;
  icon: string;
  name: string;
  color: string;
  /** Archived categories still render in calendar history but don't appear in the activity picker */
  archived?: boolean;
}

export interface ICalendarNotes {
  [date: string]: string;
}

export interface ICalendarEntry {
  id: string;
  type: 'activity' | 'custom';
  /** activityId of a known category; required when type = 'activity' */
  activityId?: string;
  /** Display name; required when type = 'custom' */
  name?: string;
  /** Icon id for custom entries */
  icon?: string;
  /** Color id for custom entries */
  color?: string;
  /** HH:mm, or null for all-day */
  time: string | null;
  /** HH:mm end time, or null/undefined */
  timeEnd?: string | null;
  /** Optional note for this occurrence */
  note?: string;
  /** Client-supplied UUID of this record (sync dedupe identity); null on legacy rows. */
  clientUuid?: string | null;
  /** Server-computed hash of the content fields (identical resubmission detection). */
  contentHash?: string | null;
  /** ISO timestamp of the last write; null on rows written before sync foundations. */
  updatedAt?: string | null;
  /** Set when divergent content for the same logical record was kept alongside this row. */
  syncConflictAt?: string | null;
  /** Soft-delete timestamp; only present when deleted rows are explicitly requested. */
  deletedAt?: string | null;
}

export type ICalendarEntries = {
  [date: string]: { [entryId: string]: ICalendarEntry };
};

/** Diary row as stored (date as YYYY-MM-DD). */
export interface IRowData {
  id: number;
  date: string;
  weight: number | null;
  /** Origin of `weight`: entered in PreWorkout, or imported from Apple Health. */
  source?: 'app' | 'health';
  /** Imported Health weight when it should be shown beside the app value. */
  healthWeight?: number | null;
  kcal: number | null;
  protein: number | null;
  fat: number | null;
  carbs: number | null;
  completed?: boolean;
  /** Client-supplied UUID of this record (sync dedupe identity); null on legacy rows. */
  clientUuid?: string | null;
  /** Server-computed hash of the content fields (identical resubmission detection). */
  contentHash?: string | null;
  /** ISO timestamp of the last write; null on rows written before sync foundations. */
  updatedAt?: string | null;
  /** Set when divergent content for the same logical record was kept alongside this row. */
  syncConflictAt?: string | null;
  /** Soft-delete timestamp; only present when deleted rows are explicitly requested. */
  deletedAt?: string | null;
}

/** Tables whose records can carry a sync conflict (migration 030). */
export type ISyncConflictTable = 'diary' | 'calendar';

/**
 * Kept diary record returned by the sync-conflict resolve endpoint: the
 * regular diary fields (with the conflict marker cleared) plus the additive
 * resolution marker.
 */
export interface ISyncConflictDiaryResolution extends IRowData {
  syncConflictResolved: true;
}

/**
 * Kept calendar record returned by the sync-conflict resolve endpoint: the
 * regular calendar fields (with the conflict marker cleared) plus the
 * additive resolution marker.
 */
export interface ISyncConflictCalendarResolution extends ICalendarEntry {
  syncConflictResolved: true;
}

/** AI chat message as stored. `attachedDataset` keeps the diary rows sent with the message. */
export interface IChatMessage<TDataset = unknown> {
  attachedDataset?: TDataset[];
  parts: { text: string }[];
  role: string;
  /** Provider / model that wrote an assistant message */
  provider?: string;
  model?: string;
  /** Proposed training plan attached to an assistant message (saved on click). */
  proposedPlan?: IProposedTrainingPlan;
}

/** Import payload of one person's data (scripts/import-owner-export.ts). */
export interface IAllUserData {
  settings: IUserSettings | null;
  preferences: IUserPreferences | null;
  messages: IChatMessage[] | null;
  data: IRowData[] | null;
  calendarEntries: ICalendarEntries | null;
  calendarNotes: ICalendarNotes | null;
  activityCategories: IActivityCategory[] | null;
}
