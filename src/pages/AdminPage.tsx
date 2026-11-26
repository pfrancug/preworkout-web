import type { PersonFormValues } from './admin/types';
import type { IPerson } from '@lib/api';

import { PageContainer } from '@components/PageContainer';
import { Avatar, AvatarFallback, AvatarImage } from '@components/ui/avatar';
import { Badge } from '@components/ui/badge';
import { Button } from '@components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@components/ui/table';
import { EM_DASH } from '@constants/display';
import { useActivePerson } from '@contexts/useActivePerson';
import { createPerson, deletePerson, updatePerson } from '@lib/api';
import { getInitials } from '@lib/person';
import { ArrowRightLeft, Pencil, Plus, Trash2, Users } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { DeletePersonDialog } from './admin/DeletePersonDialog';
import { PersonFormDialog } from './admin/PersonFormDialog';

type FormState = { mode: 'create' } | { mode: 'edit'; person: IPerson } | null;

/** People management: the owner plus people whose data the owner tracks. */
export const AdminPage = () => {
  const { t, i18n } = useTranslation();
  const {
    people,
    activePersonId,
    setActivePersonId,
    refreshPeople,
    reloadActivePerson,
  } = useActivePerson();
  const [formState, setFormState] = useState<FormState>(null);
  const [personToDelete, setPersonToDelete] = useState<IPerson | null>(null);

  const nameOf = (person: IPerson) => person.name || t('nav.anonymous');

  const handleSubmit = async (values: PersonFormValues) => {
    try {
      const { birthDate, ...profile } = values;
      if (formState?.mode === 'edit') {
        // Only touch the birth date when it changed (a legacy age stays as is).
        const birthDateChanged =
          birthDate !== (formState.person.birthDate ?? '');
        await updatePerson(
          formState.person.id,
          birthDateChanged
            ? { ...profile, birthDate: birthDate || null }
            : profile,
        );
        await refreshPeople();
        if (formState.person.id === activePersonId) {
          // Reload settings of the active person (profile, calculator, chat)
          reloadActivePerson();
        }
        toast.success(t('admin.updated'));
      } else {
        await createPerson({ ...profile, birthDate: birthDate || null });
        await refreshPeople();
        toast.success(t('admin.created'));
      }
      setFormState(null);
    } catch {
      toast.error(t('common.saveError'));
    }
  };

  const handleDelete = async (person: IPerson) => {
    try {
      await deletePerson(person.id);
      // Falls back to the owner if the deleted person was active
      await refreshPeople();
      setPersonToDelete(null);
      toast.success(t('admin.deleted'));
    } catch {
      toast.error(t('common.saveError'));
    }
  };

  const handleSwitch = (person: IPerson) => {
    setActivePersonId(person.id);
    toast.success(t('admin.switched', { name: nameOf(person) }));
  };

  const sexLabel = (sex: IPerson['sex']) =>
    sex ? t(`settings.fields.${sex}`) : EM_DASH;

  return (
    <PageContainer className={'gap-4 p-4 lg:gap-8 lg:p-6'}>
      <div className={'flex flex-wrap items-end justify-between gap-4'}>
        <div className={'space-y-1'}>
          <div className={'flex items-center gap-2'}>
            <Users className={'h-8 w-8 text-primary'} />

            <h1 className={'text-3xl font-bold tracking-tight'}>
              {t('admin.title')}
            </h1>
          </div>

          <p className={'text-muted-foreground'}>{t('admin.description')}</p>
        </div>

        <Button onClick={() => setFormState({ mode: 'create' })}>
          <Plus className={'mr-2 h-4 w-4'} />
          {t('admin.add')}
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t('admin.listTitle')}</CardTitle>

          <CardDescription>
            {t('admin.listDescription', { count: people.length })}
          </CardDescription>
        </CardHeader>

        <CardContent>
          <div className={'overflow-x-auto'}>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className={'w-[50px]'} />

                  <TableHead>{t('settings.fields.name')}</TableHead>

                  <TableHead>{t('settings.fields.sex')}</TableHead>

                  <TableHead>{t('settings.fields.age')}</TableHead>

                  <TableHead>{t('settings.fields.height')}</TableHead>

                  <TableHead>{t('admin.createdAt')}</TableHead>

                  <TableHead className={'text-right'}>
                    {t('admin.actions')}
                  </TableHead>
                </TableRow>
              </TableHeader>

              <TableBody>
                {people.map((person) => {
                  const isActive = person.id === activePersonId;

                  return (
                    <TableRow key={person.id}>
                      <TableCell>
                        <Avatar className={'h-8 w-8 rounded-lg'}>
                          <AvatarImage
                            alt={nameOf(person)}
                            src={person.avatarUrl}
                          />

                          <AvatarFallback className={'rounded-lg'}>
                            {getInitials(nameOf(person))}
                          </AvatarFallback>
                        </Avatar>
                      </TableCell>

                      <TableCell>
                        <div className={'flex flex-wrap items-center gap-2'}>
                          <span className={'font-medium'}>
                            {nameOf(person)}
                          </span>

                          {person.isOwner && (
                            <Badge variant={'secondary'}>
                              {t('nav.owner')}
                            </Badge>
                          )}

                          {isActive && <Badge>{t('admin.active')}</Badge>}
                        </div>
                      </TableCell>

                      <TableCell>{sexLabel(person.sex)}</TableCell>

                      <TableCell>{person.age || EM_DASH}</TableCell>

                      <TableCell>{person.height || EM_DASH}</TableCell>

                      <TableCell>
                        {new Date(person.createdAt).toLocaleDateString(
                          i18n.language,
                        )}
                      </TableCell>

                      <TableCell>
                        <div className={'flex justify-end gap-1'}>
                          <Button
                            disabled={isActive}
                            onClick={() => handleSwitch(person)}
                            size={'sm'}
                            variant={'outline'}
                          >
                            <ArrowRightLeft className={'mr-1 h-4 w-4'} />
                            {t('admin.switchTo')}
                          </Button>

                          <Button
                            aria-label={t('common.edit')}
                            size={'icon'}
                            variant={'ghost'}
                            onClick={() =>
                              setFormState({ mode: 'edit', person })
                            }
                          >
                            <Pencil className={'h-4 w-4'} />
                          </Button>

                          {!person.isOwner && (
                            <Button
                              aria-label={t('common.delete')}
                              className={'text-destructive'}
                              onClick={() => setPersonToDelete(person)}
                              size={'icon'}
                              variant={'ghost'}
                            >
                              <Trash2 className={'h-4 w-4'} />
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          {people.length <= 1 && (
            <p className={'pt-4 text-sm text-muted-foreground'}>
              {t('admin.empty')}
            </p>
          )}
        </CardContent>
      </Card>

      {formState && (
        <PersonFormDialog
          open
          key={formState.mode === 'edit' ? formState.person.id : 'new'}
          onOpenChange={(open) => !open && setFormState(null)}
          onSubmit={handleSubmit}
          person={formState.mode === 'edit' ? formState.person : null}
        />
      )}

      <DeletePersonDialog
        onConfirm={handleDelete}
        onOpenChange={(open) => !open && setPersonToDelete(null)}
        person={personToDelete}
      />
    </PageContainer>
  );
};
