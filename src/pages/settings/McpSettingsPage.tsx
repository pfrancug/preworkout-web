import type { IOAuthConnection } from '@lib/api';

import { PageContainer } from '@components/PageContainer';
import { Button } from '@components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@components/ui/card';
import { Input } from '@components/ui/input';
import { MCP_HTTP_URL } from '@constants/mcp';
import { getOAuthConnections, revokeOAuthConnection } from '@lib/api';
import {
  BookOpen,
  Copy,
  Dumbbell,
  Library,
  Loader2,
  Plug,
  Scale,
  Target,
  Unplug,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

const TOOLS = [
  { key: 'workouts', icon: Dumbbell },
  { key: 'diary', icon: BookOpen },
  { key: 'weight', icon: Scale },
  { key: 'goals', icon: Target },
  { key: 'exercises', icon: Library },
] as const;

const EXAMPLE_KEYS = ['workouts', 'weight'] as const;
const STEP_KEYS = ['step1', 'step2', 'step3'] as const;

/** Settings: connect an AI app over MCP (OAuth) and manage connected apps. */
export const McpSettingsPage = () => {
  const { t, i18n } = useTranslation();
  const [connections, setConnections] = useState<IOAuthConnection[] | null>(
    null,
  );
  const [revoking, setRevoking] = useState<string | null>(null);

  const load = useCallback(() => {
    getOAuthConnections()
      .then(setConnections)
      .catch(() => {
        setConnections([]);
        toast.error(t('settings.mcp.connected.loadError'));
      });
  }, [t]);

  useEffect(() => {
    load();
  }, [load]);

  const formatDate = (iso: string) =>
    new Date(iso).toLocaleString(i18n.language, {
      dateStyle: 'medium',
      timeStyle: 'short',
    });

  const copyEndpoint = async () => {
    try {
      await navigator.clipboard.writeText(MCP_HTTP_URL);
      toast.success(t('settings.mcp.endpoint.copied'));
    } catch {
      toast.error(t('common.error'));
    }
  };

  const revoke = async (clientId: string) => {
    setRevoking(clientId);
    try {
      await revokeOAuthConnection(clientId);
      setConnections(
        (list) => list?.filter((item) => item.clientId !== clientId) ?? null,
      );
      toast.success(t('settings.mcp.connected.revoked'));
    } catch {
      toast.error(t('settings.mcp.connected.revokeError'));
    } finally {
      setRevoking(null);
    }
  };

  return (
    <PageContainer className={'gap-4 p-4 lg:gap-8 lg:p-6'}>
      <div className={'space-y-1'}>
        <h1 className={'text-3xl font-bold tracking-tight'}>
          {t('settings.mcp.pageTitle')}
        </h1>

        <p className={'text-muted-foreground'}>
          {t('settings.mcp.pageDescription')}
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t('settings.mcp.what.title')}</CardTitle>

          <CardDescription>
            {t('settings.mcp.what.description')}
          </CardDescription>
        </CardHeader>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('settings.mcp.connect.title')}</CardTitle>

          <CardDescription>
            {t('settings.mcp.connect.description')}
          </CardDescription>
        </CardHeader>

        <CardContent className={'space-y-4'}>
          <div className={'flex flex-col gap-2 sm:flex-row'}>
            <Input
              readOnly
              aria-label={t('settings.mcp.endpoint.title')}
              className={'font-mono text-sm'}
              value={MCP_HTTP_URL}
            />

            <Button onClick={copyEndpoint} type={'button'} variant={'outline'}>
              <Copy />
              {t('common.copy')}
            </Button>
          </div>

          <ol className={'list-decimal space-y-2 pl-5 text-sm'}>
            {STEP_KEYS.map((key) => (
              <li key={key}>{t(`settings.mcp.connect.${key}`)}</li>
            ))}
          </ol>

          <p className={'text-sm text-muted-foreground'}>
            {t('settings.mcp.apps.description')}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('settings.mcp.connected.title')}</CardTitle>

          <CardDescription>
            {t('settings.mcp.connected.description')}
          </CardDescription>
        </CardHeader>

        <CardContent className={'space-y-4'}>
          {connections === null ? (
            <Loader2 className={'size-5 animate-spin text-muted-foreground'} />
          ) : connections.length === 0 ? (
            <p className={'text-sm text-muted-foreground'}>
              {t('settings.mcp.connected.empty')}
            </p>
          ) : (
            <ul className={'divide-y rounded-md border'}>
              {connections.map((item) => (
                <li
                  key={item.clientId}
                  className={
                    'flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between'
                  }
                >
                  <div className={'flex min-w-0 items-start gap-3'}>
                    <Plug
                      className={'mt-0.5 size-4 shrink-0 text-muted-foreground'}
                    />

                    <div className={'min-w-0 space-y-0.5'}>
                      <p className={'truncate font-medium'}>{item.name}</p>

                      {item.redirectHost && (
                        <p className={'truncate text-xs text-muted-foreground'}>
                          {item.redirectHost}
                        </p>
                      )}

                      <p className={'text-xs text-muted-foreground'}>
                        {t('settings.mcp.connected.connectedAt', {
                          date: formatDate(item.connectedAt),
                        })}
                        {' · '}
                        {item.lastUsedAt
                          ? t('settings.mcp.connected.lastUsed', {
                              date: formatDate(item.lastUsedAt),
                            })
                          : t('settings.mcp.connected.neverUsed')}
                      </p>
                    </div>
                  </div>

                  <Button
                    disabled={revoking === item.clientId}
                    onClick={() => revoke(item.clientId)}
                    size={'sm'}
                    type={'button'}
                    variant={'outline'}
                  >
                    {revoking === item.clientId ? (
                      <Loader2 className={'animate-spin'} />
                    ) : (
                      <Unplug />
                    )}
                    {t('settings.mcp.connected.revoke')}
                  </Button>
                </li>
              ))}
            </ul>
          )}

          <p className={'text-sm text-muted-foreground'}>
            {t('settings.mcp.connected.privacy')}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('settings.mcp.tools.title')}</CardTitle>

          <CardDescription>
            {t('settings.mcp.tools.description')}
          </CardDescription>
        </CardHeader>

        <CardContent>
          <ul className={'space-y-3'}>
            {TOOLS.map((tool) => (
              <li className={'flex items-start gap-3 text-sm'} key={tool.key}>
                <tool.icon
                  className={'mt-0.5 size-4 shrink-0 text-muted-foreground'}
                />

                <span>{t(`settings.mcp.tools.${tool.key}`)}</span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('settings.mcp.examples.title')}</CardTitle>

          <CardDescription>
            {t('settings.mcp.examples.description')}
          </CardDescription>
        </CardHeader>

        <CardContent>
          <ul className={'space-y-2'}>
            {EXAMPLE_KEYS.map((key) => (
              <li
                key={key}
                className={
                  'rounded-md border bg-muted/40 px-3 py-2 text-sm italic'
                }
              >
                {t(`settings.mcp.examples.${key}`)}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </PageContainer>
  );
};
