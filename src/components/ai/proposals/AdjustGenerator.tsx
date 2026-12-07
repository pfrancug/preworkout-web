import type { AdjustGeneratorProps } from './types';

import { AiProviderSelect } from '@components/ai/AiProviderSelect';
import { BackgroundBanner } from '@components/ai/BackgroundBanner';
import { Button } from '@components/ui/button';
import { Card, CardContent } from '@components/ui/card';
import { Label } from '@components/ui/label';
import { Textarea } from '@components/ui/textarea';
import { AI_ENABLED } from '@constants/features';
import { useActivePerson } from '@contexts/useActivePerson';
import { useSettings } from '@contexts/useSettings';
import { useAiJobs } from '@hooks/useAiJobs';
import { useAiStatus } from '@hooks/useAiStatus';
import { aiErrorText, streamAiSse } from '@lib/ai';
import { adjustStreamUrl, refreshProposals } from '@lib/api';
import { Loader2, Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

/** Ask the model for a structured proposal (it never changes the plan itself). */
export const AdjustGenerator = ({ planId }: AdjustGeneratorProps) => {
  const { t, i18n } = useTranslation();
  const { activePersonId } = useActivePerson();
  const { preferences, updatePreference } = useSettings();
  const { status, refresh } = useAiStatus();
  const [instructions, setInstructions] = useState('');
  const [running, setRunning] = useState(false);
  const [chars, setChars] = useState(0);
  const [loadingModel, setLoadingModel] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { active: adjustJobs } = useAiJobs('plan-adjust');
  const generatingInBackground = adjustJobs.some(
    (job) => job.planId === planId || !job.planId,
  );

  useEffect(() => {
    if (!AI_ENABLED) {
      return;
    }
    if (!generatingInBackground) {
      void refreshProposals(activePersonId);
    }
  }, [generatingInBackground, activePersonId]);

  const provider = preferences.aiProvider;
  const model =
    provider === 'local'
      ? (status?.local.activeModel ?? status?.local.model ?? '')
      : (status?.xai.model ?? '');

  const generate = async () => {
    if (!AI_ENABLED) {
      return;
    }
    setRunning(true);
    setChars(0);
    setError(null);
    try {
      await streamAiSse(
        adjustStreamUrl(activePersonId, planId),
        {
          provider,
          lang: i18n.language,
          ...(instructions.trim() ? { instructions: instructions.trim() } : {}),
        },
        {
          onMeta: () => {},
          onLoadingModel: setLoadingModel,
          onChunk: (full) => {
            setLoadingModel(null);
            setChars(full.length);
          },
        },
      );
      await refreshProposals(activePersonId);
    } catch (err) {
      setError(aiErrorText(err, t, model));
      void refresh();
    } finally {
      setRunning(false);
      setLoadingModel(null);
    }
  };

  return (
    <Card>
      <CardContent className={'space-y-4'}>
        <p className={'text-sm text-muted-foreground'}>
          {t('training.adjust.intro')}
        </p>

        <div className={'grid gap-4 sm:grid-cols-[1fr_auto]'}>
          <div className={'space-y-1'}>
            <Label htmlFor={'adjust-instructions'}>
              {t('training.adjust.instructions')}
            </Label>

            <Textarea
              disabled={!AI_ENABLED}
              id={'adjust-instructions'}
              maxLength={1000}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder={t('training.adjust.instructionsPlaceholder')}
              rows={2}
              value={instructions}
            />
          </div>

          <div className={'space-y-1'}>
            <Label>{t('chat.provider.label')}</Label>

            <AiProviderSelect
              className={'w-56'}
              disabled={!AI_ENABLED}
              onChange={(p) => updatePreference('aiProvider', p)}
              status={status}
              value={provider}
            />
          </div>
        </div>

        <Button
          disabled={!AI_ENABLED || running}
          onClick={() => void generate()}
        >
          {running ? (
            <Loader2 className={'mr-2 h-4 w-4 animate-spin'} />
          ) : (
            <Sparkles className={'mr-2 h-4 w-4'} />
          )}
          {t('training.adjust.generate')}
        </Button>

        {loadingModel && (
          <p className={'text-xs text-muted-foreground'}>
            {t('chat.loadingModel', { model: loadingModel })}
          </p>
        )}

        {running && !loadingModel && (
          <p className={'text-xs text-muted-foreground'}>
            {t('training.adjust.generating', { model, chars })}
          </p>
        )}

        {generatingInBackground && !running && (
          <BackgroundBanner
            message={t('training.adjust.generatingInBackground')}
          />
        )}

        {error && <p className={'text-sm text-destructive'}>{error}</p>}
      </CardContent>
    </Card>
  );
};
