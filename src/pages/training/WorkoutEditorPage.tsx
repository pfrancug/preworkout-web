import type { IWorkoutInput } from '@lib/api';

import { WorkoutSourceCard } from '@components/ai/quicklog/WorkoutSourceCard';
import { PageContainer } from '@components/PageContainer';
import { ConfirmDeleteDialog } from '@components/training/ConfirmDeleteDialog';
import { DraftStatus } from '@components/training/DraftStatus';
import { ExercisePicker } from '@components/training/ExercisePicker';
import { PageHeader } from '@components/training/PageHeader';
import { UnsavedChangesDialog } from '@components/training/UnsavedChangesDialog';
import { WorkoutExerciseCard } from '@components/training/WorkoutExerciseCard';
import { WorkoutSessionFields } from '@components/training/WorkoutSessionFields';
import { Button } from '@components/ui/button';
import { Card, CardContent } from '@components/ui/card';
import { PLANS_IN_USE } from '@constants/features';
import { useActivePerson } from '@contexts/useActivePerson';
import { useActivityCategoryList } from '@hooks/useActivityCategoryList';
import { sameJson, useEditorDraft } from '@hooks/useEditorDraft';
import { useExercises } from '@hooks/useExercises';
import { usePlanDay } from '@hooks/usePlanDay';
import { useUnsavedChangesGuard } from '@hooks/useUnsavedChangesGuard';
import { useWorkoutSource } from '@hooks/useWorkoutSource';
import { deleteWorkout, loadWorkout, saveWorkout } from '@lib/api';
import { isQueuedSave } from '@lib/outbox/outbox';
import {
  emptyWorkout,
  moveItem,
  newWorkoutExercise,
  toDateKey,
  workoutFromPlanDay,
} from '@lib/training';
import { ArrowLeft, Dumbbell, Loader2, Plus, Save, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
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
  const queryDay = isNew && PLANS_IN_USE ? params.get('day') : null;
  const newDate = params.get('date') ?? toDateKey(new Date());
  /** Editor state; `base` = last saved version (or the fresh new workout). */
  const [draft, setDraft] = useState<IWorkoutInput | null>(null);
  const [base, setBase] = useState<IWorkoutInput | null>(null);
  const drafts = useEditorDraft<IWorkoutInput>(
    activePersonId,
    'workout',
    workoutId ??
      `new-${params.get('quick') ? 'quick' : (queryDay ?? 'free')}-${newDate}`,
  );
  const { restore } = drafts;
  const started = useRef(false);
  const dirty = !!draft && !!base && !sameJson(draft, base);
  const guard = useUnsavedChangesGuard(dirty);
  const [notFound, setNotFound] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saving, setSaving] = useState(false);

  const planDayId = PLANS_IN_USE ? (draft?.planDayId ?? queryDay) : null;
  const {
    plan,
    day,
    targets,
    loading: planLoading,
  } = usePlanDay(planDayId, isNew ? params.get('plan') : null);
  // Quick log source: by workout once saved, else by the draft's source id
  const source = useWorkoutSource(
    activePersonId,
    workoutId ?? null,
    isNew ? (draft?.sourceId ?? null) : null,
  );

  // Existing workout
  useEffect(() => {
    if (!workoutId) {
      return;
    }
    let cancelled = false;
    loadWorkout(activePersonId, workoutId)
      .then(async (w) => {
        const value = await restore(w);
        if (!cancelled) {
          setBase(w);
          setDraft(value);
        }
      })
      .catch(() => !cancelled && setNotFound(true));

    return () => {
      cancelled = true;
    };
  }, [activePersonId, workoutId, restore]);

  // New workout: wait for the plan day (if any), build it once, restore a draft
  useEffect(() => {
    if (!isNew || started.current || (queryDay && planLoading)) {
      return;
    }
    started.current = true;
    const fresh =
      plan && day
        ? workoutFromPlanDay(plan, day, newDate)
        : emptyWorkout(newDate);
    void restore(fresh).then((value) => {
      setBase(fresh);
      setDraft(value);
    });
  }, [isNew, queryDay, planLoading, plan, day, newDate, restore]);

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

  /** Superset letters in order of appearance (A, B, ...). */
  const groupLabels = new Map<string, string>();
  for (const item of draft.exercises) {
    if (item.groupId && !groupLabels.has(item.groupId)) {
      groupLabels.set(item.groupId, String.fromCharCode(65 + groupLabels.size));
    }
  }

  /** Every change: editor state + draft (localStorage now, DB debounced). */
  const update = (next: IWorkoutInput) => {
    setDraft(next);
    drafts.save(next, base);
  };
  const setExercises = (exercises: IWorkoutInput['exercises']) =>
    update({ ...draft, exercises });

  const clearDraft = () => {
    drafts.clear();
    setDraft(base);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const saved = await saveWorkout(activePersonId, workoutId ?? null, draft);
      drafts.clear();
      toast.success(t('training.workouts.saved'));
      // Back to the read-only preview
      guard.allowNext();
      navigate(`/workouts/${saved.id}`, { replace: true });
    } catch (error) {
      if (!isQueuedSave(error)) {
        toast.error(error instanceof Error ? error.message : String(error));
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!workoutId) {
      return;
    }
    await deleteWorkout(activePersonId, workoutId);
    drafts.clear();
    toast.success(t('training.workouts.deleted'));
    guard.allowNext();
    navigate('/workouts');
  };

  return (
    <PageContainer className={'gap-4 p-4 lg:gap-6 lg:p-6'}>
      <PageHeader
        icon={<Dumbbell className={'h-8 w-8 text-primary'} />}
        actions={
          <>
            <Button
              variant={'ghost'}
              onClick={() =>
                navigate(isNew ? '/workouts' : `/workouts/${workoutId}`)
              }
            >
              <ArrowLeft className={'mr-2 h-4 w-4'} />
              {isNew
                ? t('training.workouts.title')
                : t('training.view.preview')}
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

      <DraftStatus
        isNew={isNew}
        onClear={clearDraft}
        restored={drafts.restored}
        savedAt={drafts.savedAt}
      />

      <Card className={'py-4'}>
        <CardContent className={'px-4'}>
          <WorkoutSessionFields
            categories={categories}
            onChange={update}
            planLabel={plan && day ? `${plan.name}: ${day.name}` : null}
            value={draft}
          />
        </CardContent>
      </Card>

      {source && (
        <WorkoutSourceCard
          compareTo={isNew ? draft : source.finalSnapshot}
          source={source}
          unsaved={isNew}
        />
      )}

      {draft.exercises.length === 0 && (
        <p className={'text-sm text-muted-foreground'}>
          {t('training.workouts.noExercises')}
        </p>
      )}

      <div className={'space-y-3'}>
        {draft.exercises.map((item, index) => (
          <WorkoutExerciseCard
            byId={byId}
            count={draft.exercises.length}
            exercise={byId.get(item.exerciseId)}
            groupLabel={item.groupId ? groupLabels.get(item.groupId) : null}
            index={index}
            item={item}
            key={item.id}
            sequenceIds={item.sequence ?? []}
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

      <UnsavedChangesDialog blocker={guard.blocker} />
    </PageContainer>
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
