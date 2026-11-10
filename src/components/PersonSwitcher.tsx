import { Avatar, AvatarFallback, AvatarImage } from '@components/ui/avatar';
import { Badge } from '@components/ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@components/ui/dropdown-menu';
import { SidebarMenuButton } from '@components/ui/sidebar';
import { useSidebar } from '@components/ui/sidebar-context';
import { useActivePerson } from '@contexts/useActivePerson';
import { getInitials } from '@lib/person';
import { Check, ChevronsUpDown, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

/** Global selector of the person whose data the whole app operates on. */
export const PersonSwitcher = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { isMobile, setOpenMobile } = useSidebar();
  const { people, activePerson, activePersonId, setActivePersonId } =
    useActivePerson();

  const nameOf = (name?: string) => name || t('nav.anonymous');
  const activeName = nameOf(activePerson?.name);

  const handleSelect = (personId: string, name: string) => {
    if (personId === activePersonId) {
      return;
    }
    setActivePersonId(personId);
    toast.success(t('admin.switched', { name: nameOf(name) }));
    if (isMobile) {
      setOpenMobile(false);
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <SidebarMenuButton
          className={'data-[state=open]:bg-sidebar-accent'}
          size={'lg'}
          tooltip={`${t('nav.activePerson')}: ${activeName}`}
        >
          <Avatar className={'h-8 w-8 rounded-lg'}>
            <AvatarImage alt={activeName} src={activePerson?.avatarUrl} />

            <AvatarFallback className={'rounded-lg'}>
              {getInitials(activeName)}
            </AvatarFallback>
          </Avatar>

          <div className={'grid flex-1 text-left text-sm leading-tight'}>
            <span className={'truncate text-xs text-muted-foreground'}>
              {activePerson?.isOwner
                ? t('nav.activePersonOwner')
                : t('nav.activePerson')}
            </span>

            <span className={'truncate font-medium'}>{activeName}</span>
          </div>

          <ChevronsUpDown className={'ml-auto size-4'} />
        </SidebarMenuButton>
      </DropdownMenuTrigger>

      <DropdownMenuContent
        align={'start'}
        className={'w-(--radix-dropdown-menu-trigger-width) min-w-56'}
        side={isMobile ? 'bottom' : 'right'}
      >
        <DropdownMenuLabel className={'text-xs text-muted-foreground'}>
          {t('nav.switchPerson')}
        </DropdownMenuLabel>

        {people.map((person) => (
          <DropdownMenuItem
            className={'gap-2'}
            key={person.id}
            onSelect={() => handleSelect(person.id, person.name)}
          >
            <Avatar className={'h-6 w-6 rounded-md'}>
              <AvatarImage alt={nameOf(person.name)} src={person.avatarUrl} />

              <AvatarFallback className={'rounded-md text-xs'}>
                {getInitials(nameOf(person.name))}
              </AvatarFallback>
            </Avatar>

            <span className={'flex-1 truncate'}>{nameOf(person.name)}</span>

            {person.isOwner && (
              <Badge variant={'secondary'}>{t('nav.owner')}</Badge>
            )}

            {person.id === activePersonId && <Check className={'size-4'} />}
          </DropdownMenuItem>
        ))}

        <DropdownMenuSeparator />

        <DropdownMenuItem
          className={'gap-2'}
          onSelect={() => {
            navigate('/admin');
            if (isMobile) {
              setOpenMobile(false);
            }
          }}
        >
          <Users className={'size-4'} />
          {t('nav.managePeople')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
