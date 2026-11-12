import type { IExercise } from '@lib/api';

import { ConfirmDeleteDialog } from '@components/training/ConfirmDeleteDialog';
import { ExerciseDetails } from '@components/training/ExerciseDetails';
import { ExerciseFormDialog } from '@components/training/ExerciseFormDialog';
import { ExerciseList } from '@components/training/ExerciseList';
import { PageHeader } from '@components/training/PageHeader';
import { Button } from '@components/ui/button';
import { Switch } from '@components/ui/switch';
import { useExercises } from '@hooks/useExercises';
import { deleteExercise } from '@lib/api';
import { BookOpen, Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';

/** Exercise library browser: search, details, progression, custom exercises. */
export const ExercisesPage = () => {
  const { t } = useTranslation();
  const { exercises, byId } = useExercises();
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
    <div className={'flex w-full flex-1 flex-col gap-4 p-4 lg:gap-6 lg:p-6'}>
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

      <div
        className={
          selected
            ? 'grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,26rem)] xl:grid-cols-[minmax(0,1fr)_minmax(22rem,30rem)]'
            : 'grid min-h-0 flex-1'
        }
      >
        <ExerciseList
          byId={byId}
          className={'h-[70vh] min-w-0'}
          exercises={exercises}
          onSelect={(e) => setSelectedId(e.id)}
          selectedId={selectedId}
          showArchived={showArchived}
          toolbar={
            <label
              className={'flex items-center gap-2 text-sm whitespace-nowrap'}
            >
              <Switch
                checked={showArchived}
                onCheckedChange={setShowArchived}
              />
              {t('training.exercises.showArchived')}
            </label>
          }
        />

        {selected ? (
          <div className={'min-w-0'}>
            <ExerciseDetails
              byId={byId}
              exercise={selected}
              exercises={exercises}
              onDelete={() => setToDelete(selected)}
              onEdit={() => setEditing(selected)}
              onNavigate={(e) => setSelectedId(e.id)}
            />
          </div>
        ) : null}
      </div>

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
    </div>
  );
};
