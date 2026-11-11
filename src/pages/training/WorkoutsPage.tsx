import type { ITrainingPlan } from '@lib/api';

import { ExerciseChipList } from '@components/training/ExerciseChipList';
import { PageHeader } from '@components/training/PageHeader';
import { TermTooltip } from '@components/training/TermTooltip';
import { Badge } from '@components/ui/badge';
import { Button } from '@components/ui/button';
import { Card, CardContent } from '@components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@components/ui/dropdown-menu';
import { AI_ENABLED } from '@constants/features';
import { useActivePerson } from '@contexts/useActivePerson';
import { useExercises } from '@hooks/useExercises';
import { usePlans } from '@hooks/usePlans';
import { useWorkouts } from '@hooks/useWorkouts';
import { loadPlan } from '@lib/api';
import { ClipboardList, Dumbbell, Play, Plus, Zap } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';

/** Workout log of the active person: newest first, start from a plan day. */
export const WorkoutsPage = () => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { activePersonId } = useActivePerson();
  const { workouts, loading } = useWorkouts();
  const { byId } = useExercises();
  const { plans } = usePlans();
  const [loadedPlan, setLoadedPlan] = useState<ITrainingPlan | null>(null);

  const activePlanId = plans.find((p) => p.isActive)?.id ?? null;
  const activePlan = loadedPlan?.id === activePlanId ? loadedPlan : null;

  useEffect(() => {
    if (!activePlanId) {
      return;
    }
    let cancelled = false;
    loadPlan(activePersonId, activePlanId)
      .then((plan) => !cancelled && setLoadedPlan(plan))
      .catch(() => !cancelled && setLoadedPlan(null));

    return () => {
      cancelled = true;
    };
  }, [activePersonId, activePlanId]);

  const formatDate = (date: string) =>
    new Date(`${date}T00:00:00`).toLocaleDateString(i18n.language, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });

  return (
    <div
      className={
        'mx-auto flex w-full max-w-5xl flex-1 flex-col gap-4 p-4 lg:gap-6 lg:p-6'
      }
    >
      <PageHeader
        description={t('training.workouts.description')}
        icon={<Dumbbell className={'h-8 w-8 text-primary'} />}
        title={t('training.workouts.title')}
        actions={
          <>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant={'outline'}>
                  <ClipboardList className={'mr-2 h-4 w-4'} />
                  {t('training.workouts.fromPlan')}
                </Button>
              </DropdownMenuTrigger>

              <DropdownMenuContent align={'end'}>
                {activePlan && activePlan.days.length > 0 ? (
                  <>
                    <DropdownMenuLabel>{activePlan.name}</DropdownMenuLabel>

                    {activePlan.days.map((day) => (
                      <DropdownMenuItem
                        key={day.id}
                        onSelect={() =>
                          navigate(
                            `/workouts/new?plan=${activePlan.id}&day=${day.id}`,
                          )
                        }
                      >
                        {day.week
                          ? `${t('training.fields.week')} ${day.week}: ${day.name}`
                          : day.name}
                      </DropdownMenuItem>
                    ))}
                  </>
                ) : (
                  <DropdownMenuItem disabled>
                    {t('training.workouts.fromPlanEmpty')}
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>

            {AI_ENABLED && (
              <Button
                onClick={() => navigate('/workouts/quick')}
                variant={'outline'}
              >
                <Zap className={'mr-2 h-4 w-4'} />
                {t('training.quickLog.button')}
              </Button>
            )}

            <Button
              onClick={() => navigate('/workouts/new')}
              variant={'outline'}
            >
              <Plus className={'mr-2 h-4 w-4'} />
              {t('training.workouts.log')}
            </Button>

            <Button onClick={() => navigate('/live')}>
              <Play className={'mr-2 h-4 w-4'} />
              {t('training.live.startButton')}
            </Button>
          </>
        }
      />

      {!loading && workouts.length === 0 && (
        <p className={'text-sm text-muted-foreground'}>
          {t('training.workouts.empty')}
        </p>
      )}

      <div className={'space-y-2'}>
        {workouts.map((w) => (
          <Card
            className={'cursor-pointer py-3 transition-colors hover:bg-accent'}
            key={w.id}
            onClick={() => navigate(`/workouts/${w.id}`)}
          >
            <CardContent className={'flex flex-wrap items-center gap-3 px-4'}>
              <div className={'w-32 shrink-0 text-sm text-muted-foreground'}>
                {formatDate(w.date)}
              </div>

              <div className={'flex min-w-0 flex-1 flex-col gap-1'}>
                <div className={'flex flex-wrap items-center gap-2'}>
                  <span className={'font-medium'}>
                    {w.title || t('training.workouts.untitled')}
                  </span>

                  {w.planDayName && (
                    <Badge variant={'secondary'}>
                      {w.planName ? `${w.planName}: ` : ''}
                      {w.planDayName}
                    </Badge>
                  )}
                </div>

                <ExerciseChipList
                  byId={byId}
                  ids={w.exerciseIds}
                  names={w.exerciseNames}
                />

                {w.setNotes.length > 0 && (
                  <span
                    title={w.setNotes.join('\n')}
                    className={
                      'truncate text-xs text-muted-foreground/80 italic'
                    }
                  >
                    {w.setNotes.join(' · ')}
                  </span>
                )}
              </div>

              <div
                className={
                  'flex shrink-0 gap-3 text-xs text-muted-foreground tabular-nums'
                }
              >
                <span>
                  {t('training.workouts.setsCount', { count: w.setCount })}
                </span>

                {w.durationMin !== null && (
                  <span>{`${w.durationMin} ${t('training.units.min')}`}</span>
                )}

                {w.rpe !== null && (
                  <span>
                    <TermTooltip term={'rpe'}>{'RPE'}</TermTooltip> {w.rpe}
                  </span>
                )}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
};
