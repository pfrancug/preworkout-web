import type { IExercise } from '@lib/api';

import { PageContainer } from '@components/PageContainer';
import { ConfirmDeleteDialog } from '@components/training/ConfirmDeleteDialog';
import { ExerciseDetails } from '@components/training/ExerciseDetails';
import { ExerciseFormDialog } from '@components/training/ExerciseFormDialog';
import { ExerciseList } from '@components/training/ExerciseList';
import { PageHeader } from '@components/training/PageHeader';
import { Button } from '@components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@components/ui/sheet';
import { Switch } from '@components/ui/switch';
import { useExercises } from '@hooks/useExercises';
import { deleteExercise } from '@lib/api';
import { BookOpen, Plus } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';

/** Exercise library browser: search, details, progression, custom exercises. */
export const ExercisesPage = () => {
  const { t } = useTranslation();
  const { exercises, byId, error, retry } = useExercises();
  // ?id= selects an exercise (links from the exercise cards)
  const [searchParams] = useSearchParams();
  const linkedId = searchParams.get('id');
  const [selectedId, setSelectedId] = useState<string | null>(linkedId);

  useEffect(() => {
    if (linkedId) {
      setSelectedId(linkedId);
    }
  }, [linkedId]);
  const [showArchived, setShowArchived] = useState(false);
  /** undefined = closed, null = new, exercise = edit. */
  const [editing, setEditing] = useState<IExercise | null | undefined>();
  const [toDelete, setToDelete] = useState<IExercise | null>(null);

  const selected = selectedId ? byId.get(selectedId) : undefined;

  const handleSelect = useCallback((exercise: IExercise) => {
    setSelectedId(exercise.id);
  }, []);

  const handleSheetOpenChange = useCallback((open: boolean) => {
    if (!open) {
      setSelectedId(null);
    }
  }, []);

  const handleDelete = async () => {
    if (!toDelete) {
      return;
    }
    try {
      await deleteExercise(toDelete.id);
      toast.success(t('training.exercises.deleted'));
      setSelectedId(null);
    } catch {
      toast.error(t('training.exercises.inUse'));
    } finally {
      setToDelete(null);
    }
  };

  return (
    <PageContainer className={'gap-4 p-4 lg:gap-6 lg:p-6'}>
      <PageHeader
        description={t('training.exercises.description')}
        icon={<BookOpen className={'h-8 w-8 text-primary'} />}
        title={t('training.exercises.title')}
        actions={
          <Button onClick={() => setEditing(null)}>
            <Plus className={'mr-2 h-4 w-4'} />
            {t('training.exercises.add')}
          </Button>
        }
      />

      {error && (
        <div className={'flex items-center gap-3'}>
          <p className={'text-sm text-destructive'}>{t('common.loadError')}</p>
          <Button onClick={() => void retry()} size={'sm'} variant={'outline'}>
            {t('common.retry')}
          </Button>
        </div>
      )}

      <ExerciseList
        byId={byId}
        className={'h-[70vh] min-w-0'}
        exercises={exercises}
        onSelect={handleSelect}
        selectedId={selectedId}
        showArchived={showArchived}
        toolbar={
          <label
            className={'flex items-center gap-2 text-sm whitespace-nowrap'}
          >
            <Switch checked={showArchived} onCheckedChange={setShowArchived} />
            {t('training.exercises.showArchived')}
          </label>
        }
      />

      <Sheet onOpenChange={handleSheetOpenChange} open={!!selected}>
        <SheetContent
          className={'w-full gap-0 overflow-y-auto p-4 pt-12 sm:max-w-lg'}
          side={'right'}
        >
          {selected ? (
            <>
              <SheetHeader className={'sr-only'}>
                <SheetTitle>{selected.name}</SheetTitle>
              </SheetHeader>
              <ExerciseDetails
                byId={byId}
                className={'border-0 bg-transparent shadow-none'}
                exercise={selected}
                exercises={exercises}
                onDelete={() => setToDelete(selected)}
                onEdit={() => setEditing(selected)}
                onNavigate={(e) => setSelectedId(e.id)}
              />
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      {editing !== undefined && (
        <ExerciseFormDialog
          open
          exercise={editing}
          exercises={exercises}
          key={editing?.id ?? 'new'}
          onOpenChange={(open) => !open && setEditing(undefined)}
          onSaved={(saved) => {
            setEditing(undefined);
            setSelectedId(saved.id);
          }}
        />
      )}

      <ConfirmDeleteDialog
        onConfirm={handleDelete}
        onOpenChange={(open) => !open && setToDelete(null)}
        open={!!toDelete}
        title={t('training.exercises.deleteTitle')}
        description={t('training.exercises.deleteConfirm', {
          name: toDelete?.name ?? '',
        })}
      />
    </PageContainer>
  );
};
