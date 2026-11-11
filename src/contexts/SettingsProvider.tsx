import type { IUserPreferences, IUserSettings } from './SettingsContext';
import type { AiProvider } from '@lib/api';
import type { ReactNode } from 'react';

import { Loader } from '@components/Loader';
import { AI_ENABLED } from '@constants/features';
import {
  loadAiStatus,
  loadPreferences,
  loadUserSettings,
  savePreferences,
  saveUserSettings,
} from '@lib/api';
import { startTransition, useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import {
  defaultPreferences,
  defaultSettings,
  SettingsContext,
} from './SettingsContext';
import { useActivePerson } from './useActivePerson';

const fetchUserSettings = async (userId: string): Promise<IUserSettings> => {
  const storedSettings = await loadUserSettings(userId);

  return storedSettings
    ? { ...defaultSettings, ...storedSettings }
    : defaultSettings;
};

/**
 * No explicit choice yet: xAI on a cloud deploy, else local when Ollama
 * runs with the model pulled, otherwise xAI when its key is configured.
 */
const preferredAiProvider = (status: {
  cloud?: boolean;
  local: { available: boolean };
  xai: { available: boolean };
}): AiProvider => {
  if (status.cloud || (!status.local.available && status.xai.available)) {
    return 'xai';
  }

  return 'local';
};

const defaultAiProvider = async (): Promise<AiProvider> => {
  if (!AI_ENABLED) {
    return 'local';
  }
  try {
    return preferredAiProvider(await loadAiStatus());
  } catch {
    return 'local';
  }
};

const fetchPreferences = async (): Promise<{
  preferences: IUserPreferences;
  isNew: boolean;
  persistProvider?: boolean;
}> => {
  const storedPreferences = await loadPreferences();
  let aiProvider = storedPreferences?.aiProvider ?? (await defaultAiProvider());
  let persistProvider = false;
  if (AI_ENABLED && aiProvider === 'local') {
    try {
      const preferred = preferredAiProvider(await loadAiStatus());
      if (preferred === 'xai') {
        aiProvider = 'xai';
        persistProvider = !!storedPreferences;
      }
    } catch {
      // keep the detected / stored value
    }
  }

  return storedPreferences
    ? {
        preferences: {
          ...defaultPreferences,
          ...storedPreferences,
          aiProvider,
        },
        isNew: false,
        persistProvider,
      }
    : { preferences: { ...defaultPreferences, aiProvider }, isNew: true };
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
  const { activePersonId, refreshPeople } = useActivePerson();
  const [state, setState] = useState<SettingsState>({ status: 'loading' });

  // Load the active person's settings (+ global preferences) once on mount
  useEffect(() => {
    Promise.all([fetchUserSettings(activePersonId), fetchPreferences()])
      .then(([loadedSettings, { preferences, isNew, persistProvider }]) => {
        // For new users, save the detected browser language to preferences
        const loadedPreferences = isNew
          ? { ...preferences, language: i18n.language }
          : preferences;

        if (isNew || persistProvider) {
          savePreferences(loadedPreferences).catch(() => {});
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
  }, [i18n, activePersonId]);

  const updatePreference = useCallback(
    (field: keyof IUserPreferences, value: boolean | string) => {
      setState((prev) => {
        if (prev.status !== 'loaded') {
          return prev;
        }

        const updated = { ...prev.preferences, [field]: value };
        savePreferences(updated).catch(() => {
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
        await saveUserSettings(activePersonId, newSettings);
        // Keep the person switcher / people list in sync
        refreshPeople().catch(() => {});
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
    [i18n, activePersonId, refreshPeople],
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
