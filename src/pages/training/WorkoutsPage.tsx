import type { ITrainingPlan } from '@lib/api';

import { DisabledAiControl } from '@components/DisabledAiControl';
import { PageContainer } from '@components/PageContainer';
import { PageHeader } from '@components/training/PageHeader';
import { Button } from '@components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@components/ui/dropdown-menu';
import { AI_ENABLED, PLANS_IN_USE } from '@constants/features';
import { useActivePerson } from '@contexts/useActivePerson';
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
  const { workouts, loading, error, retry } = useWorkouts();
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
      day: 'numeric',
      month: 'short',
    });

  return (
    <PageContainer className={'gap-3 p-3 sm:gap-6 sm:p-6'}>
      <PageHeader
        description={t('training.workouts.description')}
        icon={<Dumbbell className={'h-8 w-8 text-primary'} />}
        title={t('training.workouts.title')}
        actions={
          <>
            {PLANS_IN_USE && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    aria-label={t('training.workouts.fromPlan')}
                    className={'h-9'}
                    size={'sm'}
                    variant={'outline'}
                  >
                    <ClipboardList className={'h-4 w-4 sm:mr-1.5'} />
                    <span className={'hidden sm:inline'}>
                      {t('training.workouts.fromPlan')}
                    </span>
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
            )}

            {AI_ENABLED ? (
              <Button
                aria-label={t('training.quickLog.button')}
                className={'h-9'}
                onClick={() => navigate('/workouts/quick')}
                size={'sm'}
                variant={'outline'}
              >
                <Zap className={'h-4 w-4 sm:mr-1.5'} />
                <span className={'hidden sm:inline'}>
                  {t('training.quickLog.button')}
                </span>
              </Button>
            ) : (
              <DisabledAiControl>
                <Button
                  disabled
                  aria-label={t('training.quickLog.button')}
                  className={'h-9'}
                  size={'sm'}
                  variant={'outline'}
                >
                  <Zap className={'h-4 w-4 sm:mr-1.5'} />
                  <span className={'hidden sm:inline'}>
                    {t('training.quickLog.button')}
                  </span>
                </Button>
              </DisabledAiControl>
            )}

            <Button
              aria-label={t('training.workouts.log')}
              className={'h-9'}
              onClick={() => navigate('/workouts/new')}
              size={'sm'}
              variant={'outline'}
            >
              <Plus className={'h-4 w-4 sm:mr-1.5'} />
              <span className={'hidden sm:inline'}>
                {t('training.workouts.log')}
              </span>
            </Button>

            <Button
              className={'h-9'}
              onClick={() => navigate('/live')}
              size={'sm'}
            >
              <Play className={'mr-1.5 h-4 w-4'} />
              {t('training.live.startButton')}
            </Button>
          </>
        }
      />

      <a
        href={`/api/people/${encodeURIComponent(activePersonId)}/workouts/export`}
        className={
          'text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline'
        }
      >
        {t('training.workouts.export')}
      </a>

      {error && (
        <div className={'flex items-center gap-3'}>
          <p className={'text-sm text-destructive'}>{t('common.loadError')}</p>
          <Button onClick={() => void retry()} size={'sm'} variant={'outline'}>
            {t('common.retry')}
          </Button>
        </div>
      )}

      {!loading && !error && workouts.length === 0 && (
        <p className={'text-sm text-muted-foreground'}>
          {t('training.workouts.empty')}
        </p>
      )}

      <div
        className={
          'divide-y divide-border/60 overflow-hidden rounded-xl border border-border/50'
        }
      >
        {workouts.map((w) => {
          const summary = [
            t('plans.exercisesCount', { count: w.exerciseCount }),
            t('training.workouts.setsCount', { count: w.setCount }),
            w.durationMin !== null
              ? `${w.durationMin} ${t('training.units.min')}`
              : null,
            w.rpe !== null ? `RPE ${w.rpe}` : null,
          ]
            .filter(Boolean)
            .join(' · ');

          return (
            <button
              key={w.id}
              onClick={() => navigate(`/workouts/${w.id}`)}
              type={'button'}
              className={
                'flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-accent/60'
              }
            >
              <span
                className={
                  'w-14 shrink-0 text-xs leading-tight text-muted-foreground'
                }
              >
                {formatDate(w.date)}
              </span>
              <span className={'min-w-0 flex-1'}>
                <span className={'block truncate text-[15px] font-medium'}>
                  {w.title || t('training.workouts.untitled')}
                </span>
                <span
                  className={
                    'mt-0.5 block truncate text-xs text-muted-foreground'
                  }
                >
                  {w.planDayName
                    ? `${w.planName ? `${w.planName}: ` : ''}${w.planDayName} · ${summary}`
                    : summary}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </PageContainer>
  );
};
