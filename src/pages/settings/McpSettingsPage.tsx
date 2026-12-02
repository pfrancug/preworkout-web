import type { IOAuthConnection } from '@lib/api';

import { PageContainer } from '@components/PageContainer';
import { Button } from '@components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@components/ui/card';
import { Input } from '@components/ui/input';
import { MCP_HTTP_URL } from '@constants/mcp';
import { getOAuthConnections, revokeOAuthConnection } from '@lib/api';
import { Copy, Loader2, Plug, Unplug } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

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
          <CardTitle>{t('settings.mcp.endpoint.title')}</CardTitle>
        </CardHeader>

        <CardContent className={'space-y-3'}>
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

          <p className={'text-sm text-muted-foreground'}>
            {t('settings.mcp.connect.howTo')}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('settings.mcp.connected.title')}</CardTitle>
        </CardHeader>

        <CardContent>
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
        </CardContent>
      </Card>
    </PageContainer>
  );
};
