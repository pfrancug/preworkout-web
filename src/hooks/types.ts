import type { Blocker } from 'react-router-dom';

export interface UseCalendarDataOptions {
  userId?: string;
}

export interface EditorDraft<T> {
  /** Time of the last saved draft change (ISO), null = no draft */
  savedAt: string | null;
  /** The editor opened with a restored draft */
  restored: boolean;
  /** Draft data if one exists (newer of localStorage / server), else `base` */
  restore: (base: T) => Promise<T>;
  /** Save a change; equal to `base` = no draft */
  save: (value: T, base: T | null) => void;
  /** Drop the draft (localStorage + server) */
  clear: () => void;
}

export interface UnsavedChangesGuard {
  blocker: Blocker;
  allowNext: () => void;
}
