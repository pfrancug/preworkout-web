import type { IPlanDay, ITrainingPlan } from '@lib/api';

import { Button } from '@components/ui/button';
import { Card, CardContent } from '@components/ui/card';
import { MIDDLE_DOT } from '@constants/display';
import { useActivePlan } from '@hooks/useActivePlan';
import { useExercises } from '@hooks/useExercises';
import { useLivePrefs } from '@hooks/useLivePrefs';
import { useLiveSession } from '@hooks/useLiveSession';
import { usePlanDay } from '@hooks/usePlanDay';
import { unlockAudio } from '@lib/live/alerts';
import { createSession, elapsedMs } from '@lib/live/session';
import { formatTarget, toDateKey } from '@lib/training';
import { ArrowLeft, Loader2, Play, TriangleAlert, Zap } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';

import { formatClock, formatElapsed } from './format';
import { Stepper } from './Stepper';

interface LiveStartProps {
  planId: string | null;
  dayId: string | null;
}

const DayPreview = ({ day }: { day: IPlanDay }) => {
  const { t } = useTranslation();
  const { byId } = useExercises();
  const units = {
    reps: t('training.units.reps'),
    seconds: t('training.units.seconds'),
    kg: t('training.units.kg'),
  };

  return (
    <ol className={'space-y-1 text-sm'}>
      {day.exercises.map((e, i) => {
        const ex = byId.get(e.exerciseId);
        const target = ex ? formatTarget(e, ex.measurement, units) : '';

        return (
          <li className={'flex gap-2'} key={e.id}>
            <span
              className={'w-5 shrink-0 text-muted-foreground tabular-nums'}
            >{`${i + 1}.`}</span>
            <span className={'min-w-0 flex-1'}>
              <span className={'font-medium'}>{ex?.name ?? e.exerciseId}</span>
              {target && (
                <span
                  className={'text-muted-foreground tabular-nums'}
                >{` ${MIDDLE_DOT} ${target}`}</span>
              )}
            </span>
          </li>
        );
      })}
    </ol>
  );
};

/**
 * Start screen: a plan day (from the link or the active plan's days) or an
 * ad hoc workout. Warns when another session is still running.
 */
export const LiveStart = ({ planId, dayId }: LiveStartProps) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { session, set } = useLiveSession();
  const { prefs, update: updatePrefs } = useLivePrefs();
  const linked = usePlanDay(dayId, planId);
  const active = useActivePlan();
  const [now] = useState(() => Date.now());

  const start = (plan: ITrainingPlan | null, day: IPlanDay | null) => {
    unlockAudio();
    set(
      createSession({
        date: toDateKey(new Date()),
        now: Date.now(),
        defaultRest: prefs.defaultRest,
        plan,
        day,
      }),
    );
    navigate('/live', { replace: true });
  };

  const bigButton = 'h-14 w-full rounded-xl text-base font-semibold';
  const showLinked = !!dayId;
  const days = active.plan?.days ?? [];

  return (
    <div className={'flex h-full min-h-0 flex-col'}>
      <header
        className={
          'flex shrink-0 items-center gap-2 border-b px-2 pt-[max(env(safe-area-inset-top),0.25rem)] pb-1'
        }
      >
        <Button
          aria-label={t('training.live.back')}
          className={'size-12'}
          onClick={() => navigate('/workouts')}
          size={'icon'}
          variant={'ghost'}
        >
          <ArrowLeft className={'size-6'} />
        </Button>
        <h1 className={'text-lg font-semibold'}>{t('training.live.title')}</h1>
      </header>

      <main className={'min-h-0 flex-1 overflow-y-auto overscroll-contain'}>
        <div
          className={
            'mx-auto flex w-full max-w-2xl flex-col gap-4 p-4 pb-[max(env(safe-area-inset-bottom),1rem)]'
          }
        >
          {session && (
            <Card className={'border-primary py-4'}>
              <CardContent className={'space-y-3 px-4'}>
                <p className={'flex items-center gap-2 font-semibold'}>
                  <TriangleAlert className={'size-5 text-primary'} />
                  {t('training.live.runningTitle')}
                </p>
                <p className={'text-sm text-muted-foreground'}>
                  {t('training.live.runningHint', {
                    title: session.title || t('training.workouts.untitled'),
                    time: formatElapsed(elapsedMs(session, now)),
                  })}
                </p>
                <Button
                  className={bigButton}
                  onClick={() => navigate('/live', { replace: true })}
                >
                  <Play className={'size-5'} />
                  {t('training.live.backToSession')}
                </Button>
              </CardContent>
            </Card>
          )}

          {showLinked && (
            <Card className={'py-4'}>
              <CardContent className={'space-y-3 px-4'}>
                {linked.loading ? (
                  <Loader2
                    className={'size-6 animate-spin text-muted-foreground'}
                  />
                ) : linked.plan && linked.day ? (
                  <>
                    <div>
                      <p className={'text-xs text-muted-foreground uppercase'}>
                        {linked.plan.name}
                      </p>
                      <p className={'text-xl font-bold'}>{linked.day.name}</p>
                    </div>
                    <DayPreview day={linked.day} />
                    <Button
                      className={bigButton}
                      onClick={() => start(linked.plan, linked.day)}
                      variant={session ? 'outline' : 'default'}
                    >
                      <Play className={'size-5'} />
                      {session
                        ? t('training.live.replaceAndStart')
                        : t('training.live.start')}
                    </Button>
                  </>
                ) : (
                  <p className={'text-sm text-muted-foreground'}>
                    {t('training.live.dayNotFound')}
                  </p>
                )}
              </CardContent>
            </Card>
          )}

          {!showLinked && (
            <>
              <Button
                className={bigButton}
                onClick={() => start(null, null)}
                variant={session ? 'outline' : 'default'}
              >
                <Zap className={'size-5'} />
                {session
                  ? t('training.live.replaceAdHoc')
                  : t('training.live.startAdHoc')}
              </Button>

              <section className={'space-y-2'}>
                <p
                  className={
                    'text-xs font-medium text-muted-foreground uppercase'
                  }
                >
                  {active.plan
                    ? t('training.live.fromPlan', { plan: active.plan.name })
                    : t('training.live.fromPlanTitle')}
                </p>
                {active.loading ? (
                  <Loader2
                    className={'size-6 animate-spin text-muted-foreground'}
                  />
                ) : days.length === 0 ? (
                  <p className={'text-sm text-muted-foreground'}>
                    {t('training.workouts.fromPlanEmpty')}
                  </p>
                ) : (
                  days.map((day) => (
                    <Card className={'py-3'} key={day.id}>
                      <CardContent className={'space-y-3 px-4'}>
                        <div
                          className={
                            'flex items-baseline justify-between gap-2'
                          }
                        >
                          <p className={'font-semibold'}>
                            {day.week
                              ? `${t('training.fields.week')} ${day.week}: ${day.name}`
                              : day.name}
                          </p>
                          <span
                            className={'shrink-0 text-xs text-muted-foreground'}
                          >
                            {t('training.workouts.exercisesCount', {
                              count: day.exercises.length,
                            })}
                          </span>
                        </div>
                        <DayPreview day={day} />
                        <Button
                          className={'h-12 w-full rounded-xl'}
                          disabled={day.exercises.length === 0}
                          onClick={() => start(active.plan, day)}
                          variant={'secondary'}
                        >
                          <Play className={'size-4'} />
                          {session
                            ? t('training.live.replaceAndStart')
                            : t('training.live.start')}
                        </Button>
                      </CardContent>
                    </Card>
                  ))
                )}
              </section>
            </>
          )}

          <Stepper
            integer
            ariaLabel={t('training.live.defaultRest')}
            max={600}
            onChange={(v) => updatePrefs({ defaultRest: v ?? 0 })}
            size={'md'}
            step={15}
            unit={t('training.units.seconds')}
            value={prefs.defaultRest}
            label={t('training.live.defaultRestLabel', {
              time: formatClock(prefs.defaultRest),
            })}
          />
          <p className={'text-xs text-muted-foreground'}>
            {t('training.live.startHint')}
          </p>
        </div>
      </main>
    </div>
  );
};
