import type { IUserPreferences, IUserSettings } from './SettingsContext';
import type { AiProvider, IBootstrap } from '@lib/api';
import type { ReactNode } from 'react';

import { AI_ENABLED } from '@constants/features';
import {
  loadAiStatus,
  loadPreferences,
  loadUserSettings,
  savePreferences,
  saveUserSettings,
} from '@lib/api';
import { loadBootstrap, readCachedBootstrap } from '@lib/bootstrap';
import { startTransition, useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import {
  defaultPreferences,
  defaultSettings,
  SettingsContext,
} from './SettingsContext';
import { useActivePerson } from './useActivePerson';

const mergeSettings = (
  stored: IUserSettings | null | undefined,
): IUserSettings =>
  stored ? { ...defaultSettings, ...stored } : defaultSettings;

const mergePreferences = (
  stored: IUserPreferences | null | undefined,
  aiProvider: AiProvider,
): IUserPreferences =>
  stored
    ? { ...defaultPreferences, ...stored, aiProvider }
    : { ...defaultPreferences, aiProvider };

const settingsFromBootstrap = (
  data: IBootstrap | null,
  personId: string,
): { settings: IUserSettings; preferences: IUserPreferences } | null => {
  if (!data?.session.authenticated) {
    return null;
  }
  const settings =
    !data.personId || data.personId === personId
      ? mergeSettings(data.settings)
      : defaultSettings;

  return {
    settings,
    preferences: mergePreferences(
      data.preferences,
      data.preferences?.aiProvider ?? defaultPreferences.aiProvider,
    ),
  };
};

const fetchUserSettings = async (userId: string): Promise<IUserSettings> =>
  mergeSettings(await loadUserSettings(userId));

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

const refinePreferences = async (
  storedPreferences: IUserPreferences | null,
): Promise<{
  preferences: IUserPreferences;
  isNew: boolean;
  persistProvider?: boolean;
}> => {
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
        preferences: mergePreferences(storedPreferences, aiProvider),
        isNew: false,
        persistProvider,
      }
    : { preferences: { ...defaultPreferences, aiProvider }, isNew: true };
};

const fetchPreferences = async (): Promise<{
  preferences: IUserPreferences;
  isNew: boolean;
  persistProvider?: boolean;
}> => refinePreferences(await loadPreferences());

type SettingsState = {
  settings: IUserSettings;
  preferences: IUserPreferences;
};

export const SettingsProvider = ({ children }: { children: ReactNode }) => {
  const { i18n } = useTranslation();
  const { activePersonId, refreshPeople } = useActivePerson();
  const [state, setState] = useState<SettingsState>(() => {
    const cached = settingsFromBootstrap(readCachedBootstrap(), activePersonId);

    return (
      cached ?? {
        settings: defaultSettings,
        preferences: defaultPreferences,
      }
    );
  });

  // Load the active person's settings (+ global preferences) once on mount
  useEffect(() => {
    const apply = (
      loadedSettings: IUserSettings,
      preferences: IUserPreferences,
      isNew: boolean,
      persistProvider?: boolean,
    ) => {
      const loadedPreferences = isNew
        ? { ...preferences, language: i18n.language }
        : preferences;

      if (isNew || persistProvider) {
        savePreferences(loadedPreferences).catch(() => {});
      }

      if (
        loadedPreferences.language &&
        loadedPreferences.language !== i18n.language
      ) {
        i18n.changeLanguage(loadedPreferences.language);
        localStorage.setItem('i18nextLng', loadedPreferences.language);
      }

      startTransition(() => {
        setState({
          settings: loadedSettings,
          preferences: loadedPreferences,
        });
      });
    };

    loadBootstrap(activePersonId)
      .then(async (data) => {
        if (data.session.authenticated) {
          const settings =
            !data.personId || data.personId === activePersonId
              ? mergeSettings(data.settings)
              : await fetchUserSettings(activePersonId);
          const refined = await refinePreferences(data.preferences);

          apply(
            settings,
            refined.preferences,
            refined.isNew,
            refined.persistProvider,
          );

          return;
        }

        const [loadedSettings, prefs] = await Promise.all([
          fetchUserSettings(activePersonId),
          fetchPreferences(),
        ]);
        apply(
          loadedSettings,
          prefs.preferences,
          prefs.isNew,
          prefs.persistProvider,
        );
      })
      .catch(async () => {
        try {
          const [loadedSettings, prefs] = await Promise.all([
            fetchUserSettings(activePersonId),
            fetchPreferences(),
          ]);
          apply(
            loadedSettings,
            prefs.preferences,
            prefs.isNew,
            prefs.persistProvider,
          );
        } catch {
          // Keep the cached / default shell rather than blocking the app.
        }
      });
  }, [i18n, activePersonId]);

  const updatePreference = useCallback(
    (field: keyof IUserPreferences, value: boolean | string) => {
      setState((prev) => {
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
        setState((prev) => ({ ...prev, settings: newSettings }));
      } catch {
        toast.error(i18n.t('settings.saveSettingsError'));
        throw new Error('Save failed');
      }
    },
    [i18n, activePersonId, refreshPeople],
  );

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
