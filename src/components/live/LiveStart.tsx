import type { IPlanDay, ITrainingPlan } from '@lib/api';

import { MIDDLE_DOT } from '@constants/display';
import { PLANS_IN_USE } from '@constants/features';
import { useActivePlan } from '@hooks/useActivePlan';
import { useExercises } from '@hooks/useExercises';
import { useLivePrefs } from '@hooks/useLivePrefs';
import { useLiveSession } from '@hooks/useLiveSession';
import { useNow } from '@hooks/useNow';
import { usePlanDay } from '@hooks/usePlanDay';
import { unlockAudio } from '@lib/live/alerts';
import { createSession, elapsedMs } from '@lib/live/session';
import { formatTarget, toDateKey } from '@lib/training';
import { cn } from '@lib/utils';
import { ChevronLeft, Loader2, Play, Zap } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';

import { formatClock, formatElapsed } from './format';
import { LvCta, LvIconButton, LvPill } from './ui';

import './live.css';

interface LiveStartProps {
  planId: string | null;
  dayId: string | null;
}

/** A new session starting now (outside render: reads the clock). */
const freshSession = (
  defaultRest: number,
  plan: ITrainingPlan | null,
  day: IPlanDay | null,
) =>
  createSession({
    date: toDateKey(new Date()),
    now: Date.now(),
    defaultRest,
    plan,
    day,
  });

const REST_CHOICES = [45, 60, 90, 120, 180];
const SHOWN = 5;

const DayCard = ({
  day,
  plan,
  featured,
  replacing,
  defaultRest,
  onStart,
}: {
  day: IPlanDay;
  plan: ITrainingPlan | null;
  featured?: boolean;
  replacing: boolean;
  defaultRest: number;
  onStart: () => void;
}) => {
  const { t } = useTranslation();
  const { byId } = useExercises();
  const units = {
    reps: t('training.units.reps'),
    seconds: t('training.units.seconds'),
    kg: t('training.units.kg'),
  };
  const sets = day.exercises.reduce((n, e) => n + (e.targetSets ?? 3), 0);
  const minutes = Math.round(
    day.exercises.reduce(
      (n, e) => n + (e.targetSets ?? 3) * (45 + (e.restSeconds ?? defaultRest)),
      0,
    ) / 60,
  );
  const caption = [
    day.week ? `${t('training.fields.week')} ${day.week}` : null,
    plan?.name,
  ]
    .filter(Boolean)
    .join(` ${MIDDLE_DOT} `);

  return (
    <div
      className={cn(
        'lv-glass relative flex flex-col overflow-hidden rounded-[30px] p-5',
        featured ? 'w-full' : 'w-[82%] max-w-[340px] shrink-0 snap-center',
      )}
    >
      <span
        aria-hidden
        className={
          'pointer-events-none absolute -top-16 -right-12 size-48 rounded-full bg-[var(--lv-ember)] opacity-25 blur-3xl'
        }
      />
      <span
        aria-hidden
        className={
          'pointer-events-none absolute -bottom-20 -left-10 size-40 rounded-full bg-[var(--lv-violet)] opacity-20 blur-3xl'
        }
      />
      {caption && <p className={'lv-caps relative'}>{caption}</p>}
      <h2
        className={
          'relative mt-1 text-[26px] leading-tight font-extrabold tracking-tight'
        }
      >
        {day.name}
      </h2>
      <p className={'lv-num relative mt-1 text-[14px] text-[var(--lv-muted)]'}>
        {[
          t('training.workouts.exercisesCount', {
            count: day.exercises.length,
          }),
          t('training.live.setsCount', { count: sets }),
          `~${minutes} min`,
        ].join(` ${MIDDLE_DOT} `)}
      </p>
      <ol className={'relative mt-4 flex-1 space-y-2'}>
        {day.exercises.slice(0, SHOWN).map((e, i) => {
          const ex = byId.get(e.exerciseId);

          return (
            <li className={'flex items-baseline gap-3 text-[15px]'} key={e.id}>
              <span className={'lv-num w-4 shrink-0 text-[13px] text-white/35'}>
                {i + 1}
              </span>
              <span className={'min-w-0 flex-1 truncate font-medium'}>
                {ex?.name ?? e.exerciseId}
              </span>
              {ex && (
                <span
                  className={
                    'lv-num shrink-0 text-[13px] text-[var(--lv-muted)]'
                  }
                >
                  {formatTarget(e, ex.measurement, units)}
                </span>
              )}
            </li>
          );
        })}
        {day.exercises.length > SHOWN && (
          <li className={'pl-7 text-[13px] text-[var(--lv-faint)]'}>
            {t('training.live.andMore', {
              count: day.exercises.length - SHOWN,
            })}
          </li>
        )}
      </ol>
      <LvCta
        className={'relative mt-5 h-14'}
        disabled={day.exercises.length === 0}
        onClick={onStart}
      >
        <Play className={'size-5 fill-white'} />
        {replacing
          ? t('training.live.replaceAndStart')
          : t('training.live.start')}
      </LvCta>
    </div>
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
  const now = useNow(!!session, 1000);

  const start = (plan: ITrainingPlan | null, day: IPlanDay | null) => {
    unlockAudio();
    set(freshSession(prefs.defaultRest, plan, day));
    navigate('/live', { replace: true });
  };

  const days = PLANS_IN_USE ? (active.plan?.days ?? []) : [];
  const today = new Date().toLocaleDateString(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });

  return (
    <div className={'lv-root fixed inset-0 z-40 flex h-dvh flex-col'}>
      <div aria-hidden className={'lv-ambient'} />
      <header
        className={
          'flex shrink-0 items-center justify-between px-4 pt-[max(env(safe-area-inset-top),10px)] pb-1'
        }
      >
        <LvIconButton
          aria-label={t('training.live.back')}
          onClick={() => navigate('/workouts')}
        >
          <ChevronLeft className={'size-5'} />
        </LvIconButton>
        <span className={'lv-caps'}>{t('training.live.title')}</span>
        <span className={'size-11'} />
      </header>

      <main className={'lv-scroll min-h-0 flex-1'}>
        <div
          className={
            'mx-auto flex w-full max-w-md flex-col gap-6 pt-6 pb-[max(env(safe-area-inset-bottom),24px)]'
          }
        >
          <div className={'lv-screen-in px-5'}>
            <p className={'lv-caps'}>{today}</p>
            <h1
              className={
                'mt-1 text-[40px] leading-[1.02] font-black tracking-tight'
              }
            >
              {t('training.live.heroTitle')}
            </h1>
            <p className={'mt-2 text-[16px] text-[var(--lv-muted)]'}>
              {t('training.live.heroHint')}
            </p>
          </div>

          {session && (
            <div className={'lv-screen-in px-5'}>
              <button
                onClick={() => navigate('/live', { replace: true })}
                type={'button'}
                className={
                  'lv-glass lv-press flex w-full items-center gap-4 rounded-[26px] border-[color-mix(in_srgb,var(--lv-danger)_45%,transparent)] p-4 text-left'
                }
              >
                <span
                  className={
                    'relative grid size-12 shrink-0 place-items-center rounded-full bg-[var(--lv-danger)]/20'
                  }
                >
                  <span
                    className={
                      'lv-blink size-3 rounded-full bg-[var(--lv-danger)] shadow-[0_0_12px_var(--lv-danger)]'
                    }
                  />
                </span>
                <span className={'min-w-0 flex-1'}>
                  <span className={'lv-caps block'}>
                    {t('training.live.runningTitle')}
                  </span>
                  <span className={'block truncate text-[17px] font-semibold'}>
                    {session.title || t('training.workouts.untitled')}
                  </span>
                </span>
                <span className={'lv-num text-[22px] font-bold'}>
                  {formatElapsed(elapsedMs(session, now))}
                </span>
              </button>
            </div>
          )}

          {dayId ? (
            <div className={'lv-screen-in px-5'}>
              {linked.loading ? (
                <Loader2
                  className={'mx-auto size-7 animate-spin text-white/50'}
                />
              ) : linked.day ? (
                <DayCard
                  featured
                  day={linked.day}
                  defaultRest={prefs.defaultRest}
                  onStart={() => start(linked.plan, linked.day)}
                  plan={linked.plan}
                  replacing={!!session}
                />
              ) : (
                <p className={'text-[15px] text-[var(--lv-muted)]'}>
                  {t('training.live.dayNotFound')}
                </p>
              )}
            </div>
          ) : (
            <>
              <section
                className={'lv-screen-in space-y-3'}
                style={{ animationDelay: '80ms' }}
              >
                <p className={'lv-caps px-5'}>
                  {active.plan
                    ? t('training.live.fromPlan', { plan: active.plan.name })
                    : t('training.live.fromPlanTitle')}
                </p>
                {active.loading ? (
                  <Loader2
                    className={'mx-auto size-7 animate-spin text-white/50'}
                  />
                ) : days.length === 0 ? (
                  <p className={'px-5 text-[15px] text-[var(--lv-muted)]'}>
                    {t('training.workouts.fromPlanEmpty')}
                  </p>
                ) : (
                  <div
                    className={
                      'lv-scroll flex snap-x snap-mandatory gap-3 overflow-x-auto px-5 pb-1'
                    }
                  >
                    {days.map((day) => (
                      <DayCard
                        day={day}
                        defaultRest={prefs.defaultRest}
                        featured={days.length === 1}
                        key={day.id}
                        onStart={() => start(active.plan, day)}
                        plan={null}
                        replacing={!!session}
                      />
                    ))}
                  </div>
                )}
              </section>

              <div
                className={'lv-screen-in px-5'}
                style={{ animationDelay: '160ms' }}
              >
                <button
                  onClick={() => start(null, null)}
                  type={'button'}
                  className={
                    'lv-glass lv-press flex w-full items-center gap-4 rounded-[26px] p-4 text-left'
                  }
                >
                  <span
                    className={
                      'grid size-14 shrink-0 place-items-center rounded-[18px] bg-gradient-to-br from-[var(--lv-ice)] to-[var(--lv-violet)] shadow-[0_10px_30px_-8px_var(--lv-violet)]'
                    }
                  >
                    <Zap className={'size-7 fill-white text-white'} />
                  </span>
                  <span className={'min-w-0 flex-1'}>
                    <span
                      className={'block text-[18px] font-bold tracking-tight'}
                    >
                      {session
                        ? t('training.live.replaceAdHoc')
                        : t('training.live.startAdHoc')}
                    </span>
                    <span
                      className={'block text-[14px] text-[var(--lv-muted)]'}
                    >
                      {t('training.live.adHocHint')}
                    </span>
                  </span>
                </button>
              </div>
            </>
          )}

          <section
            className={'lv-screen-in space-y-3 px-5'}
            style={{ animationDelay: '220ms' }}
          >
            <p className={'lv-caps'}>{t('training.live.defaultRest')}</p>
            <div className={'flex gap-2'}>
              {REST_CHOICES.map((sec) => (
                <LvPill
                  className={'lv-num h-11 min-w-0 flex-1 px-0 text-[15px]'}
                  key={sec}
                  on={prefs.defaultRest === sec}
                  onClick={() => updatePrefs({ defaultRest: sec })}
                >
                  {formatClock(sec)}
                </LvPill>
              ))}
            </div>
            <p className={'text-[12px] leading-snug text-[var(--lv-faint)]'}>
              {t('training.live.startHint')}
            </p>
          </section>
        </div>
      </main>
    </div>
  );
};
