import { PageContainer } from '@components/PageContainer';
import { Badge } from '@components/ui/badge';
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
import {
  BookOpen,
  Copy,
  Dumbbell,
  Library,
  Plus,
  Scale,
  Target,
} from 'lucide-react';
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

/** Settings: what the MCP server can do, and a coming-soon connected-apps area. */
export const McpSettingsPage = () => {
  const { t } = useTranslation();

  const copyEndpoint = async () => {
    try {
      await navigator.clipboard.writeText(MCP_HTTP_URL);
      toast.success(t('settings.mcp.endpoint.copied'));
    } catch {
      toast.error(t('common.error'));
    }
  };

  return (
    <PageContainer className={'gap-4 p-4 lg:gap-8 lg:p-6'}>
      <div className={'space-y-1'}>
        <div className={'flex flex-wrap items-center gap-2'}>
          <h1 className={'text-3xl font-bold tracking-tight'}>
            {t('settings.mcp.pageTitle')}
          </h1>

          <Badge variant={'secondary'}>{t('settings.mcp.comingSoon')}</Badge>
        </div>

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

        <CardContent>
          <p
            className={
              'rounded-md border border-dashed bg-muted/40 px-3 py-2 text-sm'
            }
          >
            {t('settings.mcp.comingSoonNote')}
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

      <Card>
        <CardHeader>
          <CardTitle>{t('settings.mcp.apps.title')}</CardTitle>

          <CardDescription>
            {t('settings.mcp.apps.description')}
          </CardDescription>
        </CardHeader>

        <CardContent className={'space-y-4'}>
          <div className={'space-y-2'}>
            <p className={'text-sm font-medium'}>
              {t('settings.mcp.endpoint.title')}
            </p>

            <p className={'text-sm text-muted-foreground'}>
              {t('settings.mcp.endpoint.description')}
            </p>

            <div className={'flex flex-col gap-2 sm:flex-row'}>
              <Input
                readOnly
                aria-label={t('settings.mcp.endpoint.title')}
                className={'font-mono text-sm'}
                value={MCP_HTTP_URL}
              />

              <Button
                onClick={copyEndpoint}
                type={'button'}
                variant={'outline'}
              >
                <Copy />
                {t('common.copy')}
              </Button>
            </div>
          </div>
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
          <p className={'text-sm text-muted-foreground'}>
            {t('settings.mcp.connected.empty')}
          </p>

          <div className={'flex flex-wrap items-center gap-2'}>
            <Button disabled type={'button'}>
              <Plus />
              {t('settings.mcp.connected.connect')}
            </Button>

            <Badge variant={'secondary'}>{t('settings.mcp.comingSoon')}</Badge>
          </div>

          <p className={'text-sm text-muted-foreground'}>
            {t('settings.mcp.connected.privacy')}
          </p>
        </CardContent>
      </Card>
    </PageContainer>
  );
};
