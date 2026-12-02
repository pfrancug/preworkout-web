import { AiDisabledNotice } from '@components/AiDisabledNotice';
import { PersonSwitcher } from '@components/PersonSwitcher';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from '@components/ui/sidebar';
import { useSidebar } from '@components/ui/sidebar-context';
import { AI_ENABLED } from '@constants/features';
import { useSettings } from '@contexts/useSettings';
import {
  BookOpen,
  Calculator,
  CalendarDays,
  ClipboardList,
  Cpu,
  Dumbbell,
  FileText,
  Globe,
  Home,
  KeyRound,
  Library,
  MessageSquare,
  PersonStanding,
  Plug,
  SlidersHorizontal,
  Tags,
  Timer,
  User,
  Users,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router-dom';

const menuItems = [
  {
    titleKey: 'nav.dashboard',
    icon: Home,
    path: '/dashboard',
  },
  {
    titleKey: 'nav.diary',
    icon: BookOpen,
    path: '/diary',
  },
  {
    titleKey: 'nav.calendar',
    icon: CalendarDays,
    path: '/calendar',
  },
  {
    titleKey: 'nav.calculator',
    icon: Calculator,
    path: '/calculator',
  },
  {
    titleKey: 'nav.chat',
    icon: MessageSquare,
    path: '/chat',
    ai: true,
  },
  {
    titleKey: 'nav.reports',
    icon: FileText,
    path: '/reports',
    ai: true,
  },
].filter((item) => AI_ENABLED || !item.ai);

const trainingItems = [
  {
    titleKey: 'nav.live',
    icon: Timer,
    path: '/live',
  },
  {
    titleKey: 'nav.workouts',
    icon: Dumbbell,
    path: '/workouts',
  },
  {
    titleKey: 'nav.plans',
    icon: ClipboardList,
    path: '/plans',
  },
  {
    titleKey: 'nav.exercises',
    icon: Library,
    path: '/exercises',
  },
  {
    titleKey: 'nav.muscles',
    icon: PersonStanding,
    path: '/muscles',
  },
];

const settingsItems = [
  {
    titleKey: 'nav.settingsProfile',
    icon: User,
    path: '/settings/profile',
  },
  {
    titleKey: 'nav.settingsCategories',
    icon: Tags,
    path: '/settings/categories',
  },
  {
    titleKey: 'nav.settingsPreferences',
    icon: SlidersHorizontal,
    path: '/settings/preferences',
  },
  {
    titleKey: 'nav.settingsAccount',
    icon: KeyRound,
    path: '/settings/account',
  },
  {
    titleKey: 'nav.settingsMcp',
    icon: Plug,
    path: '/settings/mcp',
  },
  {
    titleKey: 'nav.system',
    icon: Cpu,
    path: '/system',
    ai: true,
  },
].filter((item) => AI_ENABLED || !item.ai);

export const AppSidebar = () => {
  const { t, i18n } = useTranslation();
  const location = useLocation();
  const { isMobile, setOpenMobile } = useSidebar();
  const { changeLanguage } = useSettings();

  const isActive = (path: string) => {
    if (path === '/dashboard') {
      return location.pathname === '/' || location.pathname === '/dashboard';
    }

    return location.pathname === path;
  };

  const isSettingsActive = (path: string) => location.pathname === path;

  const isTrainingActive = (path: string) =>
    location.pathname === path || location.pathname.startsWith(`${path}/`);

  return (
    <Sidebar collapsible={'icon'} variant={'inset'}>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild size={'lg'}>
              <Link onClick={() => isMobile && setOpenMobile(false)} to={'/'}>
                <div
                  className={
                    'flex aspect-square size-8 items-center justify-center rounded-lg bg-gradient-to-br from-primary-hover via-primary to-primary-deep text-primary-foreground shadow-[inset_0_1px_0_0_rgb(255_255_255/0.25)]'
                  }
                >
                  <Dumbbell className={'size-6'} />
                </div>

                <div className={'grid flex-1 text-left text-sm leading-tight'}>
                  <span className={'truncate font-medium'}>
                    {t('app.name')}
                  </span>

                  <span className={'truncate text-xs text-muted-foreground'}>
                    {t('app.tagline')}
                  </span>
                </div>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>

          <SidebarMenuItem>
            <PersonSwitcher />
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>{t('nav.tracking')}</SidebarGroupLabel>

          <SidebarGroupContent>
            <SidebarMenu>
              {menuItems.map((item) => (
                <SidebarMenuItem key={item.titleKey}>
                  <SidebarMenuButton
                    asChild
                    isActive={isActive(item.path)}
                    tooltip={t(item.titleKey)}
                  >
                    <Link
                      onClick={() => isMobile && setOpenMobile(false)}
                      to={item.path}
                    >
                      <item.icon />

                      <span>{t(item.titleKey)}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
              {!AI_ENABLED && (
                <SidebarMenuItem>
                  <AiDisabledNotice
                    className={
                      'px-2 py-1.5 group-data-[collapsible=icon]:hidden'
                    }
                  />
                </SidebarMenuItem>
              )}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup>
          <SidebarGroupLabel>{t('nav.training')}</SidebarGroupLabel>

          <SidebarGroupContent>
            <SidebarMenu>
              {trainingItems.map((item) => (
                <SidebarMenuItem key={item.titleKey}>
                  <SidebarMenuButton
                    asChild
                    isActive={isTrainingActive(item.path)}
                    tooltip={t(item.titleKey)}
                  >
                    <Link
                      onClick={() => isMobile && setOpenMobile(false)}
                      to={item.path}
                    >
                      <item.icon />

                      <span>{t(item.titleKey)}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup>
          <SidebarGroupLabel>{t('nav.settings')}</SidebarGroupLabel>

          <SidebarGroupContent>
            <SidebarMenu>
              {settingsItems.map((item) => (
                <SidebarMenuItem key={item.titleKey}>
                  <SidebarMenuButton
                    asChild
                    isActive={isSettingsActive(item.path)}
                    tooltip={t(item.titleKey)}
                  >
                    <Link
                      onClick={() => isMobile && setOpenMobile(false)}
                      to={item.path}
                    >
                      <item.icon />

                      <span>{t(item.titleKey)}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup>
          <SidebarGroupLabel>{t('nav.administration')}</SidebarGroupLabel>

          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton
                  asChild
                  isActive={location.pathname === '/admin'}
                  tooltip={t('nav.admin')}
                >
                  <Link
                    onClick={() => isMobile && setOpenMobile(false)}
                    to={'/admin'}
                  >
                    <Users />

                    <span>{t('nav.admin')}</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              tooltip={i18n.language === 'pl' ? 'English' : 'Polski'}
              onClick={() => {
                changeLanguage(i18n.language === 'pl' ? 'en' : 'pl');
              }}
            >
              <Globe />

              <span>{i18n.language === 'pl' ? 'English' : 'Polski'}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
};
