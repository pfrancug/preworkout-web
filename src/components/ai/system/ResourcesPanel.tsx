import type { SystemSectionProps } from './types';

import { Card, CardContent, CardHeader, CardTitle } from '@components/ui/card';
import { EM_DASH } from '@constants/display';
import { useTranslation } from 'react-i18next';

import { InfoLine as Line } from './InfoLine';
import { StateChip } from './StateChip';

/** Side panel: Ollama service, models in memory, timeouts, xAI, usage history. */
export const ResourcesPanel = ({ status }: SystemSectionProps) => {
  const { t, i18n } = useTranslation();
  const { local, xai } = status.status;
  const date = (iso: string | null) =>
    iso ? new Date(iso).toLocaleString(i18n.language) : EM_DASH;

  return (
    <div className={'space-y-4'}>
      <Card>
        <CardHeader>
          <CardTitle className={'flex items-center justify-between gap-2'}>
            {t('system.resources.ollama')}

            <StateChip
              tone={local.reachable ? 'ok' : 'error'}
              label={
                local.reachable
                  ? t('system.resources.running')
                  : t('system.resources.down')
              }
            />
          </CardTitle>
        </CardHeader>

        <CardContent className={'space-y-1.5'}>
          <Line
            label={t('system.resources.url')}
            value={status.config.ollamaBaseUrl}
          />
          <Line
            label={t('system.resources.version')}
            value={local.version ?? EM_DASH}
          />
          <Line
            label={t('system.resources.installed')}
            value={String(local.installed.length)}
          />
          <Line
            label={t('system.resources.loadTimeout')}
            value={t('system.resources.seconds', {
              n: Math.round(status.config.loadTimeoutMs / 1000),
            })}
          />
          <Line
            label={t('system.resources.idleTimeout')}
            value={t('system.resources.seconds', {
              n: Math.round(status.config.idleTimeoutMs / 1000),
            })}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('system.resources.memory')}</CardTitle>
        </CardHeader>

        <CardContent className={'space-y-3'}>
          {local.loaded.length === 0 && (
            <p className={'text-sm text-muted-foreground'}>
              {t('system.resources.noneLoaded')}
            </p>
          )}

          {local.loaded.map((m) => (
            <div className={'space-y-1'} key={m.name}>
              <p className={'truncate text-sm font-medium'}>{m.name}</p>
              <Line
                label={t('system.resources.vram')}
                value={
                  m.vramMb === null
                    ? EM_DASH
                    : `${m.vramMb} MB (GPU ${m.gpuPct ?? '?'}%)`
                }
              />
              <Line
                label={t('system.resources.context')}
                value={
                  m.contextLength === null ? EM_DASH : String(m.contextLength)
                }
              />
              <Line
                label={t('system.resources.expires')}
                value={date(m.expiresAt)}
              />
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className={'flex items-center justify-between gap-2'}>
            {t('chat.provider.xai')}

            <StateChip
              tone={xai.available ? 'ok' : 'idle'}
              label={
                xai.available
                  ? t('system.models.keySet')
                  : t('system.resources.noKey')
              }
            />
          </CardTitle>
        </CardHeader>

        <CardContent>
          <Line
            label={t('system.resources.model')}
            value={status.config.xaiModel}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('system.usage.title')}</CardTitle>
        </CardHeader>

        <CardContent className={'space-y-2'}>
          {status.usage.length === 0 && (
            <p className={'text-sm text-muted-foreground'}>
              {t('system.usage.empty')}
            </p>
          )}

          {status.usage.map((u) => (
            <div
              className={'text-sm'}
              key={`${u.source}:${u.provider}:${u.model}`}
            >
              <p className={'truncate font-medium'} title={u.model}>
                {u.model}
              </p>

              <p className={'text-xs text-muted-foreground tabular-nums'}>
                {t('system.usage.line', {
                  source: t(`system.usage.sources.${u.source}`),
                  count: u.count,
                  date: date(u.lastAt),
                })}
              </p>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
};
