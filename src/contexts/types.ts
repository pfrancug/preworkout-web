import type { IRow } from '@app-types/types';
import type { IPerson, IUserPreferences, IUserSettings } from '@lib/api';
import type { Dispatch, SetStateAction } from 'react';

export interface ActivePersonContextValue {
  /** Owner first, then people in creation order. */
  people: IPerson[];
  /** Person whose data the whole app operates on (defaults to the owner). */
  activePersonId: string;
  activePerson: IPerson | null;
  /** Bumped by `reloadActivePerson()`; part of the person-scoped tree key. */
  revision: number;
  setActivePersonId: (personId: string) => void;
  refreshPeople: () => Promise<void>;
  /** Remount the person-scoped providers (e.g. after editing the active person in /admin). */
  reloadActivePerson: () => void;
}

export interface DataContextType {
  dataSet: IRow[] | null;
  setDataSet: Dispatch<SetStateAction<IRow[] | null>>;
  isLoading: boolean;
  /** True when the local diary draft differs from the last server copy. */
  dirty: boolean;
  saving: boolean;
  /** Persist the local diary draft to the server and clear it. */
  save: () => Promise<void>;
}

// Wrapper type to track loading state without separate setState
export type DataState =
  | { status: 'loading' }
  | { status: 'loaded'; data: IRow[] | null };

export interface SettingsContextValue {
  settings: IUserSettings;
  preferences: IUserPreferences;
  updatePreference: (
    field: keyof IUserPreferences,
    value: boolean | string,
  ) => void;
  saveSettings: (newSettings: IUserSettings) => Promise<void>;
  changeLanguage: (lang: string) => void;
}

export type SettingsState = {
  settings: IUserSettings;
  preferences: IUserPreferences;
};
