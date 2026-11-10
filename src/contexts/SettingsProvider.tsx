import type { IUserPreferences, IUserSettings } from './SettingsContext';
import type { ReactNode } from 'react';

import { Loader } from '@components/Loader';
import { OWNER_ID } from '@constants/owner';
import {
  loadUserPreferences,
  loadUserSettings,
  saveUserPreferences,
  saveUserSettings,
  updateUserDisplayName,
} from '@firebase-config/database';
import { startTransition, useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import {
  defaultPreferences,
  defaultSettings,
  SettingsContext,
} from './SettingsContext';

const fetchUserSettings = async (userId: string): Promise<IUserSettings> => {
  const firebaseSettings = await loadUserSettings(userId);

  return firebaseSettings ?? defaultSettings;
};

const fetchUserPreferences = async (
  userId: string,
): Promise<{ preferences: IUserPreferences; isNew: boolean }> => {
  const firebasePreferences = await loadUserPreferences(userId);

  return firebasePreferences
    ? {
        preferences: { ...defaultPreferences, ...firebasePreferences },
        isNew: false,
      }
    : { preferences: defaultPreferences, isNew: true };
};

type SettingsState =
  | { status: 'loading' }
  | {
      status: 'loaded';
      settings: IUserSettings;
      preferences: IUserPreferences;
    };

export const SettingsProvider = ({ children }: { children: ReactNode }) => {
  const { i18n } = useTranslation();
  const [state, setState] = useState<SettingsState>({ status: 'loading' });

  // Load owner settings once on mount
  useEffect(() => {
    Promise.all([fetchUserSettings(OWNER_ID), fetchUserPreferences(OWNER_ID)])
      .then(([loadedSettings, { preferences, isNew }]) => {
        // For new users, save the detected browser language to preferences
        const loadedPreferences = isNew
          ? { ...preferences, language: i18n.language }
          : preferences;

        if (isNew) {
          saveUserPreferences(OWNER_ID, loadedPreferences).catch(() => {});
        }

        // Apply saved language preference
        if (
          loadedPreferences.language &&
          loadedPreferences.language !== i18n.language
        ) {
          i18n.changeLanguage(loadedPreferences.language);
          localStorage.setItem('i18nextLng', loadedPreferences.language);
        }

        startTransition(() => {
          setState({
            status: 'loaded',
            settings: loadedSettings,
            preferences: loadedPreferences,
          });
        });
      })
      .catch(() => {
        // Fall back to defaults so the app doesn't stay stuck on the loader
        startTransition(() => {
          setState({
            status: 'loaded',
            settings: defaultSettings,
            preferences: defaultPreferences,
          });
        });
      });
  }, [i18n]);

  const updatePreference = useCallback(
    (field: keyof IUserPreferences, value: boolean | string) => {
      setState((prev) => {
        if (prev.status !== 'loaded') {
          return prev;
        }

        const updated = { ...prev.preferences, [field]: value };
        saveUserPreferences(OWNER_ID, updated).catch(() => {
          toast.error(i18n.t('settings.savePreferencesError'));
        });

        return { ...prev, preferences: updated };
      });
    },
    [i18n],
  );

  const changeLanguage = useCallback(
    (lang: string) => {
      i18n.changeLanguage(lang);
      localStorage.setItem('i18nextLng', lang);
      updatePreference('language', lang);
    },
    [i18n, updatePreference],
  );

  const saveSettings = useCallback(
    async (newSettings: IUserSettings) => {
      try {
        await saveUserSettings(OWNER_ID, newSettings);
        // Sync display name to userDirectory (admin user list)
        updateUserDisplayName(OWNER_ID, newSettings.name).catch(() => {});
        setState((prev) => {
          if (prev.status !== 'loaded') {
            return prev;
          }

          return { ...prev, settings: newSettings };
        });
      } catch {
        toast.error(i18n.t('settings.saveSettingsError'));
        throw new Error('Save failed');
      }
    },
    [i18n],
  );

  // Don't render children until settings are loaded
  if (state.status === 'loading') {
    return <Loader />;
  }

  return (
    <SettingsContext.Provider
      value={{
        settings: state.settings,
        preferences: state.preferences,
        updatePreference,
        saveSettings,
        changeLanguage,
      }}
    >
      {children}
    </SettingsContext.Provider>
  );
};
