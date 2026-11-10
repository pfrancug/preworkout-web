import { PersonSwitcher } from '@components/PersonSwitcher';
import { Avatar, AvatarFallback, AvatarImage } from '@components/ui/avatar';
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
import { useSettings } from '@contexts/useSettings';
import { getInitials } from '@lib/person';
import {
  BookOpen,
  Calculator,
  CalendarDays,
  Database,
  Dumbbell,
  Globe,
  Home,
  MessageSquare,
  SlidersHorizontal,
  Tags,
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
    titleKey: 'nav.settingsData',
    icon: Database,
    path: '/settings/data',
  },
];

export const AppSidebar = () => {
  const { t, i18n } = useTranslation();
  const location = useLocation();
  const { isMobile, setOpenMobile } = useSidebar();
  const { settings, changeLanguage } = useSettings();

  const displayName = settings.name || t('nav.anonymous');
  const initials = getInitials(displayName);

  const isActive = (path: string) => {
    if (path === '/dashboard') {
      return location.pathname === '/' || location.pathname === '/dashboard';
    }

    return location.pathname === path;
  };

  const isSettingsActive = (path: string) => location.pathname === path;

  return (
    <Sidebar collapsible={'icon'} variant={'inset'}>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild size={'lg'}>
              <Link onClick={() => isMobile && setOpenMobile(false)} to={'/'}>
                <div
                  className={
                    'flex aspect-square size-8 items-center justify-center rounded-lg bg-gradient-to-br from-yellow-500 to-red-500 text-white'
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

          <SidebarMenuItem>
            <SidebarMenuButton
              asChild
              size={'lg'}
              tooltip={t('nav.settingsProfile')}
            >
              <Link
                onClick={() => isMobile && setOpenMobile(false)}
                to={'/settings/profile'}
              >
                <Avatar className={'h-8 w-8 rounded-lg'}>
                  <AvatarImage alt={displayName} src={settings.avatarUrl} />

                  <AvatarFallback className={'rounded-lg'}>
                    {initials}
                  </AvatarFallback>
                </Avatar>

                <div className={'grid flex-1 text-left text-sm leading-tight'}>
                  <span className={'truncate font-medium'}>{displayName}</span>
                </div>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
};
