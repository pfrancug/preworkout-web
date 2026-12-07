import type { ReactNode } from 'react';

import { Chat } from '@components/ai/Chat';
import { AppSidebar } from '@components/AppSidebar';
import { LiveResumeBanner } from '@components/live/LiveResumeBanner';
import { OutboxBanner } from '@components/OutboxBanner';
import {
  RightPanel,
  RightPanelProvider,
  RightPanelTrigger,
} from '@components/RightPanel';
import { Button } from '@components/ui/button';
import { ScrollArea } from '@components/ui/scroll-area';
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from '@components/ui/sidebar';
import { AI_ENABLED } from '@constants/features';
import { useDataSet } from '@contexts/useDataSet';
import { useSettings } from '@contexts/useSettings';
import { useIsMobile } from '@hooks/useMobile';
import { MessageSquare } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';

const PAGE_TITLE_KEYS: Record<string, string> = {
  '/': 'nav.dashboard',
  '/dashboard': 'nav.dashboard',
  '/diary': 'nav.diary',
  '/calendar': 'nav.calendar',
  '/calculator': 'nav.calculator',
  '/chat': 'nav.chat',
  '/reports': 'nav.reports',
  '/system': 'nav.system',
  '/settings/profile': 'nav.settingsProfile',
  '/settings/categories': 'nav.settingsCategories',
  '/settings/preferences': 'nav.settingsPreferences',
  '/settings/account': 'nav.settingsAccount',
  '/settings/mcp': 'nav.settingsMcp',
  '/admin': 'nav.admin',
  '/workouts': 'nav.workouts',
  '/live': 'nav.live',
  '/plans': 'nav.plans',
  '/exercises': 'nav.exercises',
  '/muscles': 'nav.muscles',
};

/** Prefixes for nested routes (e.g. /workouts/:id). */
const PAGE_TITLE_PREFIXES: [string, string][] = [
  ['/workouts/', 'nav.workouts'],
  ['/plans/', 'nav.plans'],
];

const getPageTitleKey = (pathname: string): string => {
  const exact = PAGE_TITLE_KEYS[pathname];
  if (exact) {
    return exact;
  }
  const prefixed = PAGE_TITLE_PREFIXES.find(([prefix]) =>
    pathname.startsWith(prefix),
  );

  return prefixed?.[1] ?? 'nav.dashboard';
};

interface AppLayoutProps {
  chatContent: ReactNode;
  children: ReactNode;
}

export const AppLayout = ({ chatContent, children }: AppLayoutProps) => {
  const { t } = useTranslation();
  const { preferences } = useSettings();
  const location = useLocation();
  const navigate = useNavigate();
  const { dataSet } = useDataSet();
  const isMobile = useIsMobile();

  const isChat = location.pathname === '/chat';
  const pageTitle = t(getPageTitleKey(location.pathname));

  return (
    <RightPanelProvider>
      <SidebarProvider defaultOpen={preferences.sidebarOpen}>
        <AppSidebar />

        <SidebarInset>
          <header
            className={'flex h-12 shrink-0 items-center gap-2 border-b px-4'}
          >
            <SidebarTrigger className={'-ml-1'} />

            <span className={'text-sm font-semibold tracking-tight'}>
              {pageTitle}
            </span>

            {AI_ENABLED && (
              <div className={'ml-auto'}>
                {isMobile ? (
                  <Button
                    aria-label={t('nav.chat')}
                    className={'-mr-1 size-7 [@media(pointer:coarse)]:size-11'}
                    disabled={isChat}
                    onClick={() => navigate('/chat')}
                    size={'icon'}
                    variant={'ghost'}
                  >
                    <MessageSquare className={'h-4 w-4'} />
                  </Button>
                ) : (
                  <RightPanelTrigger disabled={isChat}>
                    <Button
                      aria-label={t('nav.chat')}
                      disabled={isChat}
                      size={'icon'}
                      variant={'ghost'}
                      className={
                        '-mr-1 size-7 [@media(pointer:coarse)]:size-11'
                      }
                    >
                      <MessageSquare className={'h-4 w-4'} />
                    </Button>
                  </RightPanelTrigger>
                )}
              </div>
            )}
          </header>

          <LiveResumeBanner />
          <OutboxBanner />

          {isChat ? (
            <div className={'flex min-h-0 flex-1 flex-col overflow-hidden'}>
              {chatContent}
            </div>
          ) : (
            <ScrollArea className={'min-h-0 flex-1'}>{children}</ScrollArea>
          )}
        </SidebarInset>

        {AI_ENABLED && (
          <RightPanel suppressed={isChat}>
            <Chat dataset={dataSet} />
          </RightPanel>
        )}
      </SidebarProvider>
    </RightPanelProvider>
  );
};
