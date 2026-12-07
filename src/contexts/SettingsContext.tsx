import type { IUserPreferences, IUserSettings } from '@lib/api';

import { createContext } from 'react';

export type { IUserPreferences, IUserSettings };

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

export const defaultSettings: IUserSettings = {
  name: '',
  lastName: '',
  age: '',
  birthDate: null,
  height: '',
  sex: '',
  activity: null,
  weight: '',
  exerciseCollections: [],
};

export const defaultPreferences: IUserPreferences = {
  sidebarOpen: true,
  chatPanelOpen: false,
  language: localStorage.getItem('i18nextLng') || 'en',
  defaultCalendarView: 'month',
  // replaced on first load: xAI when a key is configured, else local
  aiProvider: 'local',
};

export const SettingsContext = createContext<SettingsContextValue | null>(null);
