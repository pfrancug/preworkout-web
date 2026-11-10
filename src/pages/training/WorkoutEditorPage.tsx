import type { IWorkoutInput } from '@lib/api';

import { ConfirmDeleteDialog } from '@components/training/ConfirmDeleteDialog';
import { ExercisePicker } from '@components/training/ExercisePicker';
import { PageHeader } from '@components/training/PageHeader';
import { WorkoutExerciseCard } from '@components/training/WorkoutExerciseCard';
import { WorkoutSessionFields } from '@components/training/WorkoutSessionFields';
import { Button } from '@components/ui/button';
import { Card, CardContent } from '@components/ui/card';
import { useActivePerson } from '@contexts/useActivePerson';
import { useActivityCategoryList } from '@hooks/useActivityCategoryList';
import { useExercises } from '@hooks/useExercises';
import { usePlanDay } from '@hooks/usePlanDay';
import { deleteWorkout, loadWorkout, saveWorkout } from '@lib/api';
import {
  emptyWorkout,
  moveItem,
  newWorkoutExercise,
  toDateKey,
  workoutFromPlanDay,
} from '@lib/training';
import { ArrowLeft, Dumbbell, Loader2, Plus, Save, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import { toast } from 'sonner';

const WorkoutEditor = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { workoutId } = useParams();
  const [params] = useSearchParams();
  const { activePersonId } = useActivePerson();
  const { byId } = useExercises();
  const categories = useActivityCategoryList();

  const isNew = !workoutId;
  const queryDay = isNew ? params.get('day') : null;
  const [draft, setDraft] = useState<IWorkoutInput | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saving, setSaving] = useState(false);

  const planDayId = draft?.planDayId ?? queryDay;
  const {
    plan,
    day,
    targets,
    loading: planLoading,
  } = usePlanDay(planDayId, isNew ? params.get('plan') : null);

  // Existing workout
  useEffect(() => {
    if (!workoutId) {
      return;
    }
    let cancelled = false;
    loadWorkout(activePersonId, workoutId)
      .then((w) => !cancelled && setDraft(w))
      .catch(() => !cancelled && setNotFound(true));

    return () => {
      cancelled = true;
    };
  }, [activePersonId, workoutId]);

  // New workout: wait for the plan day (if any), then build the draft once
  useEffect(() => {
    if (!isNew || draft || (queryDay && planLoading)) {
      return;
    }
    const date = params.get('date') ?? toDateKey(new Date());
    setDraft(
      plan && day ? workoutFromPlanDay(plan, day, date) : emptyWorkout(date),
    );
  }, [isNew, draft, queryDay, planLoading, plan, day, params]);

  if (notFound) {
    return (
      <div className={'p-6 text-sm text-muted-foreground'}>
        {t('training.workouts.notFound')}
      </div>
    );
  }
  if (!draft) {
    return (
      <div className={'flex flex-1 items-center justify-center p-6'}>
        <Loader2 className={'h-6 w-6 animate-spin text-muted-foreground'} />
      </div>
    );
  }

  const setExercises = (exercises: IWorkoutInput['exercises']) =>
    setDraft({ ...draft, exercises });

  const handleSave = async () => {
    setSaving(true);
    try {
      const saved = await saveWorkout(activePersonId, workoutId ?? null, draft);
      toast.success(t('training.workouts.saved'));
      if (isNew) {
        navigate(`/workouts/${saved.id}`, { replace: true });
      } else {
        setDraft(saved);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!workoutId) {
      return;
    }
    await deleteWorkout(activePersonId, workoutId);
    toast.success(t('training.workouts.deleted'));
    navigate('/workouts');
  };

  return (
    <div
      className={
        'mx-auto flex w-full max-w-5xl flex-1 flex-col gap-4 p-4 lg:gap-6 lg:p-6'
      }
    >
      <PageHeader
        icon={<Dumbbell className={'h-8 w-8 text-primary'} />}
        actions={
          <>
            <Button onClick={() => navigate('/workouts')} variant={'ghost'}>
              <ArrowLeft className={'mr-2 h-4 w-4'} />
              {t('training.workouts.title')}
            </Button>

            {!isNew && (
              <Button
                className={'text-destructive'}
                onClick={() => setConfirmDelete(true)}
                variant={'outline'}
              >
                <Trash2 className={'mr-2 h-4 w-4'} />
                {t('common.delete')}
              </Button>
            )}

            <Button disabled={saving} onClick={handleSave}>
              {saving ? (
                <Loader2 className={'mr-2 h-4 w-4 animate-spin'} />
              ) : (
                <Save className={'mr-2 h-4 w-4'} />
              )}
              {t('common.save')}
            </Button>
          </>
        }
        title={
          isNew
            ? t('training.workouts.newTitle')
            : t('training.workouts.editTitle')
        }
      />

      <Card className={'py-4'}>
        <CardContent className={'px-4'}>
          <WorkoutSessionFields
            categories={categories}
            onChange={setDraft}
            planLabel={plan && day ? `${plan.name}: ${day.name}` : null}
            value={draft}
          />
        </CardContent>
      </Card>

      {draft.exercises.length === 0 && (
        <p className={'text-sm text-muted-foreground'}>
          {t('training.workouts.noExercises')}
        </p>
      )}

      <div className={'space-y-3'}>
        {draft.exercises.map((item, index) => (
          <WorkoutExerciseCard
            count={draft.exercises.length}
            exercise={byId.get(item.exerciseId)}
            index={index}
            item={item}
            key={item.id}
            onChange={(updated) =>
              setExercises(
                draft.exercises.map((e) => (e.id === updated.id ? updated : e)),
              )
            }
            onMove={(dir) =>
              setExercises(moveItem(draft.exercises, index, dir))
            }
            onRemove={() =>
              setExercises(draft.exercises.filter((e) => e.id !== item.id))
            }
            target={
              item.planExerciseId ? targets.get(item.planExerciseId) : undefined
            }
          />
        ))}
      </div>

      <Button
        className={'self-start'}
        onClick={() => setPickerOpen(true)}
        variant={'outline'}
      >
        <Plus className={'mr-2 h-4 w-4'} />
        {t('training.workouts.addExercise')}
      </Button>

      <ExercisePicker
        onOpenChange={setPickerOpen}
        open={pickerOpen}
        onSelect={(exercise) => {
          setExercises([...draft.exercises, newWorkoutExercise(exercise)]);
          setPickerOpen(false);
        }}
      />

      <ConfirmDeleteDialog
        description={t('training.workouts.deleteConfirm', { date: draft.date })}
        onConfirm={handleDelete}
        onOpenChange={setConfirmDelete}
        open={confirmDelete}
        title={t('training.workouts.deleteTitle')}
      />
    </div>
  );
};

/**
 * Log a new workout (optionally from a plan day) or edit an existing one.
 * Keyed by route so switching between workouts starts from a fresh draft.
 */
export const WorkoutEditorPage = () => {
  const { workoutId } = useParams();
  const { search } = useLocation();

  return <WorkoutEditor key={workoutId ?? `new${search}`} />;
};
