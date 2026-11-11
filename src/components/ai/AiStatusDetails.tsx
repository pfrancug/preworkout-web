import type { AiStatusDetailsProps } from './types';

import { Button } from '@components/ui/button';
import { Loader2, RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { StatusLine } from './StatusLine';

/** Availability of both providers, with the fix for each problem. */
export const AiStatusDetails = ({
  status,
  checking,
  onRefresh,
}: AiStatusDetailsProps) => {
  const { t } = useTranslation();

  const xai = status?.xai;
  const local = status?.local;

  return (
    <div className={'space-y-3'}>
      {status ? (
        <>
          <StatusLine
            label={`${t('chat.provider.xai')} (${xai?.model})`}
            ok={!!xai?.available}
            detail={
              xai?.available
                ? t('settings.preferences.ai.ready')
                : t('chat.errors.xai_key_missing')
            }
          />

          <StatusLine
            label={`${t('chat.provider.local')} (${local?.activeModel ?? local?.model})`}
            ok={!!local?.available}
            detail={
              local?.available
                ? t('settings.preferences.ai.readyLocal', {
                    url: local.baseUrl,
                  })
                : local?.code
                  ? t(`chat.errors.${local.code}`, { model: local.model })
                  : ''
            }
          />

          {local?.reachable && local.loaded.length > 0 && (
            <p className={'text-xs text-muted-foreground'}>
              {t('settings.preferences.ai.loaded', {
                models: local.loaded
                  .map((m) =>
                    m.gpuPct !== null ? `${m.name} (GPU ${m.gpuPct}%)` : m.name,
                  )
                  .join(', '),
              })}
            </p>
          )}

          {local?.reachable && local.installed.length > 0 && (
            <p className={'text-xs text-muted-foreground'}>
              {t('settings.preferences.ai.installed', {
                models: local.installed.join(', '),
              })}
            </p>
          )}
        </>
      ) : (
        !checking && (
          <p className={'text-sm text-destructive'}>
            {t('settings.preferences.ai.statusError')}
          </p>
        )
      )}

      <Button
        disabled={checking}
        onClick={onRefresh}
        size={'sm'}
        variant={'outline'}
      >
        {checking ? (
          <Loader2 className={'mr-2 h-4 w-4 animate-spin'} />
        ) : (
          <RefreshCw className={'mr-2 h-4 w-4'} />
        )}
        {t('settings.preferences.ai.refresh')}
      </Button>
    </div>
  );
};
