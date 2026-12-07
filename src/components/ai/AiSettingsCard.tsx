import { AiDisabledBanner } from '@components/ai/AiDisabledBanner';
import { AiProviderSelect } from '@components/ai/AiProviderSelect';
import { AiStatusDetails } from '@components/ai/AiStatusDetails';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@components/ui/card';
import { Label } from '@components/ui/label';
import { AI_ENABLED } from '@constants/features';
import { useSettings } from '@contexts/useSettings';
import { useAiStatus } from '@hooks/useAiStatus';
import { useTranslation } from 'react-i18next';

/** Preferences: AI provider switch (xAI / local Ollama) + availability. */
export const AiSettingsCard = () => {
  const { t } = useTranslation();
  const { preferences, updatePreference } = useSettings();
  const { status, checking, refresh } = useAiStatus();

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('settings.preferences.ai.title')}</CardTitle>

        <CardDescription>
          {t('settings.preferences.ai.description')}
        </CardDescription>
      </CardHeader>

      <CardContent className={'space-y-4'}>
        {!AI_ENABLED && <AiDisabledBanner />}
        <fieldset className={'space-y-4'} disabled={!AI_ENABLED}>
          <div className={'space-y-2'}>
            <Label>{t('chat.provider.label')}</Label>
            <AiProviderSelect
              className={'h-auto w-64 py-1.5 text-sm'}
              disabled={!AI_ENABLED}
              onChange={(provider) => updatePreference('aiProvider', provider)}
              status={status}
              value={preferences.aiProvider}
            />
            <p className={'text-sm text-muted-foreground'}>
              {t('settings.preferences.ai.noFallback')}
            </p>
          </div>

          <AiStatusDetails
            checking={checking}
            onRefresh={refresh}
            status={status}
          />
        </fieldset>
      </CardContent>
    </Card>
  );
};
