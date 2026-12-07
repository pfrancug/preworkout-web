import type { IWorkout } from '@lib/api';

import { DisabledAiControl } from '@components/ai/DisabledAiControl';
import { WorkoutSourceCard } from '@components/ai/quicklog/WorkoutSourceCard';
import { PageContainer } from '@components/PageContainer';
import { PageHeader } from '@components/training/PageHeader';
import { WorkoutExerciseView } from '@components/training/view/WorkoutExerciseView';
import { Badge } from '@components/ui/badge';
import { Button } from '@components/ui/button';
import { Card, CardContent } from '@components/ui/card';
import { getActivityCategoryDisplayName } from '@constants/activities';
import { AI_ENABLED } from '@constants/features';
import { useActivePerson } from '@contexts/useActivePerson';
import { useActivityCategoryList } from '@hooks/useActivityCategoryList';
import { useDraftExists } from '@hooks/useDraftExists';
import { useExercises } from '@hooks/useExercises';
import { usePlanDay } from '@hooks/usePlanDay';
import { useWorkoutSource } from '@hooks/useWorkoutSource';
import { loadWorkout } from '@lib/api';
import { formatTarget } from '@lib/training';
import { groupWorkoutItems } from '@lib/workoutView';
import {
  ArrowLeft,
  CalendarDays,
  Clock,
  Dumbbell,
  Gauge,
  Loader2,
  Pencil,
  RefreshCw,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate, useParams } from 'react-router-dom';

const WorkoutView = ({ workoutId }: { workoutId: string }) => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const preview =
    (location.state as { preview?: IWorkout } | null)?.preview?.id === workoutId
      ? (location.state as { preview?: IWorkout }).preview
      : undefined;
  const { activePersonId } = useActivePerson();
  const { byId } = useExercises();
  const categories = useActivityCategoryList();
  const [workout, setWorkout] = useState<IWorkout | null>(preview ?? null);
  const [notFound, setNotFound] = useState(false);
  const source = useWorkoutSource(activePersonId, workoutId, null);
  const draftPending = useDraftExists(activePersonId, 'workout', workoutId);
  const { plan, day, targets } = usePlanDay(workout?.planDayId ?? null);

  useEffect(() => {
    let cancelled = false;
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const maxAttempts = 8;
    const load = () => {
      loadWorkout(activePersonId, workoutId)
        .then((w) => {
          if (!cancelled) {
            setWorkout(w);
            setNotFound(false);
          }
        })
        .catch(() => {
          if (cancelled) {
            return;
          }
          attempts += 1;
          if (attempts < maxAttempts) {
            timer = setTimeout(load, 400 * attempts);

            return;
          }
          if (!preview && !draftPending) {
            setNotFound(true);
          }
        });
    };
    load();

    return () => {
      cancelled = true;
      if (timer) {
        clearTimeout(timer);
      }
    };
  }, [activePersonId, workoutId, preview, draftPending]);

  if (notFound) {
    return (
      <div className={'p-6 text-sm text-muted-foreground'}>
        {t('training.workouts.notFound')}
      </div>
    );
  }
  if (!workout) {
    return (
      <div className={'flex flex-1 items-center justify-center p-6'}>
        <Loader2 className={'h-6 w-6 animate-spin text-muted-foreground'} />
      </div>
    );
  }

  const units = {
    reps: t('training.units.reps'),
    seconds: t('training.units.seconds'),
    minutes: t('training.units.min'),
    kg: t('training.units.kg'),
    m: t('training.units.m'),
  };
  const category = categories.find((c) => c.id === workout.categoryId);
  const date = new Date(`${workout.date}T12:00:00`).toLocaleDateString(
    i18n.language,
    { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' },
  );
  const groups = groupWorkoutItems(workout.exercises);
  const supersetLabels = new Map<string, string>();
  for (const g of groups) {
    if (g.groupId && g.items.length > 1 && !supersetLabels.has(g.groupId)) {
      supersetLabels.set(
        g.groupId,
        String.fromCharCode(65 + supersetLabels.size),
      );
    }
  }
  const edit = () => navigate(`/workouts/${workoutId}/edit`);

  return (
    <PageContainer className={'gap-3 p-3 sm:gap-6 sm:p-6'}>
      <PageHeader
        icon={<Dumbbell className={'h-8 w-8 text-primary'} />}
        title={workout.title || t('training.workouts.untitled')}
        actions={
          <>
            <Button
              className={'h-9'}
              onClick={() => navigate('/workouts')}
              size={'sm'}
              variant={'ghost'}
            >
              <ArrowLeft className={'mr-1.5 h-4 w-4'} />
              {t('training.workouts.title')}
            </Button>

            {source &&
              (AI_ENABLED ? (
                <Button
                  onClick={() => navigate(`/workouts/${workoutId}/reprocess`)}
                  variant={'outline'}
                >
                  <RefreshCw className={'mr-2 h-4 w-4'} />
                  {t('training.reprocess.button')}
                </Button>
              ) : (
                <DisabledAiControl>
                  <Button disabled variant={'outline'}>
                    <RefreshCw className={'mr-2 h-4 w-4'} />
                    {t('training.reprocess.button')}
                  </Button>
                </DisabledAiControl>
              ))}

            <Button className={'h-9'} onClick={edit} size={'sm'}>
              <Pencil className={'mr-1.5 h-4 w-4'} />
              {t('training.view.edit')}
            </Button>
          </>
        }
      />

      <div
        className={
          'flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground'
        }
      >
        <span className={'flex items-center gap-1.5 capitalize'}>
          <CalendarDays className={'h-4 w-4'} />
          {date}
        </span>

        {workout.durationMin !== null && (
          <span className={'flex items-center gap-1.5'}>
            <Clock className={'h-4 w-4'} />
            {`${workout.durationMin} ${units.minutes}`}
          </span>
        )}

        {workout.rpe !== null && (
          <span className={'flex items-center gap-1.5'}>
            <Gauge className={'h-4 w-4'} />
            {t('training.view.sessionRpe', { rpe: workout.rpe })}
          </span>
        )}

        {category && (
          <Badge variant={'outline'}>
            {getActivityCategoryDisplayName(category.name, t)}
          </Badge>
        )}

        {plan && day && (
          <Badge variant={'secondary'}>{`${plan.name}: ${day.name}`}</Badge>
        )}
      </div>

      {draftPending && (
        <div
          className={
            'flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm'
          }
        >
          <span>{t('training.view.draftPending')}</span>
          <Button onClick={edit} size={'sm'} variant={'outline'}>
            {t('training.view.continueEditing')}
          </Button>
        </div>
      )}

      {workout.exercises.length === 0 ? (
        <p className={'text-sm text-muted-foreground'}>
          {t('training.workouts.noExercises')}
        </p>
      ) : (
        <Card className={'py-3'}>
          <CardContent className={'space-y-2 px-3'}>
            {groups.map((g) => {
              const label =
                g.groupId && g.items.length > 1
                  ? supersetLabels.get(g.groupId)
                  : null;
              const rows = g.items.map(({ item, index }) => {
                const planTarget = item.planExerciseId
                  ? targets.get(item.planExerciseId)
                  : undefined;
                const exercise = byId.get(item.exerciseId);

                return (
                  <WorkoutExerciseView
                    byId={byId}
                    item={item}
                    key={item.id}
                    n={index + 1}
                    units={units}
                    target={
                      planTarget && exercise
                        ? formatTarget(planTarget, exercise.measurement, units)
                        : null
                    }
                  />
                );
              });

              return label ? (
                <div
                  key={g.groupId}
                  className={
                    'space-y-1 rounded-md border-l-2 border-primary/50 bg-primary/5 py-2 pr-2 pl-3'
                  }
                >
                  <Badge variant={'secondary'}>
                    {t('training.workouts.superset', { label })}
                  </Badge>
                  {rows}
                </div>
              ) : (
                rows
              );
            })}
          </CardContent>
        </Card>
      )}

      {workout.notes.trim() && (
        <Card className={'py-4'}>
          <CardContent className={'space-y-1 px-4'}>
            <p className={'text-xs font-medium text-muted-foreground'}>
              {t('training.fields.notes')}
            </p>
            <p className={'text-sm whitespace-pre-wrap'}>{workout.notes}</p>
          </CardContent>
        </Card>
      )}

      {source && (
        <WorkoutSourceCard
          compareTo={source.finalSnapshot}
          source={source}
          unsaved={false}
        />
      )}
    </PageContainer>
  );
};

/** Read-only preview of a saved workout; "Edit" opens the editor. */
export const WorkoutViewPage = () => {
  const { workoutId } = useParams();

  return workoutId ? (
    <WorkoutView key={workoutId} workoutId={workoutId} />
  ) : null;
};
