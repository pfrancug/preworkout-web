import type { IProposedTrainingPlan } from '@lib/api';

import { formatTarget } from '@lib/training';
import { cn } from '@lib/utils';
import { formatSeconds } from '@lib/workoutView';
import { Check, Dumbbell, Hourglass, Loader2, TrendingUp } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

export interface ProposedPlanCardProps {
  plan: IProposedTrainingPlan;
  saving?: boolean;
  onSave?: () => void;
  className?: string;
}

/** Proposed training plan in chat: days and targets, one action to save. */
export const ProposedPlanCard = ({
  plan,
  saving = false,
  onSave,
  className,
}: ProposedPlanCardProps) => {
  const { t } = useTranslation();
  const units = {
    reps: t('training.units.reps'),
    seconds: t('training.units.seconds'),
    kg: t('training.units.kg'),
  };
  const dayCount = plan.days.length;
  const savedId = plan.savedPlanId;

  return (
    <article
      className={cn(
        'mt-3 w-full max-w-lg overflow-hidden rounded-2xl border border-zinc-300/80 bg-zinc-50/80 text-zinc-900 shadow-[0_10px_40px_-24px_rgba(0,0,0,0.45)] dark:border-white/10 dark:bg-zinc-950/70 dark:text-zinc-100',
        className,
      )}
    >
      <header
        className={'border-b border-zinc-200/80 px-4 py-3 dark:border-white/10'}
      >
        <p
          className={
            'text-[10px] font-semibold tracking-[0.18em] text-zinc-500 uppercase dark:text-zinc-400'
          }
        >
          {t('chat.proposedPlan.label')}
        </p>
        <h2 className={'mt-1 text-lg font-semibold tracking-tight'}>
          {plan.name}
        </h2>
        <p className={'mt-1 text-xs text-zinc-500 dark:text-zinc-400'}>
          {t('chat.proposedPlan.meta', {
            days: dayCount,
            weeks: plan.weeks ?? '—',
          })}
        </p>
        {plan.goal.trim() ? (
          <p
            className={
              'mt-2 text-sm leading-snug text-zinc-600 dark:text-zinc-300'
            }
          >
            {plan.goal}
          </p>
        ) : null}
        {plan.rationale.trim() ? (
          <p
            className={
              'mt-2 text-sm leading-relaxed text-zinc-500 italic dark:text-zinc-400'
            }
          >
            {plan.rationale}
          </p>
        ) : null}
      </header>

      <div className={'divide-y divide-zinc-200/80 dark:divide-white/10'}>
        {plan.days.map((day) => (
          <section className={'px-4 py-3'} key={day.id}>
            <div
              className={'mb-2 flex flex-wrap items-baseline gap-x-2 gap-y-0.5'}
            >
              <h3 className={'text-sm font-semibold'}>{day.name}</h3>
              {day.week !== null && (
                <span
                  className={
                    'text-[11px] font-medium tracking-wide text-zinc-500 uppercase'
                  }
                >
                  {t('training.fields.week')} {day.week}
                </span>
              )}
            </div>
            <ol className={'space-y-2.5'}>
              {day.exercises.map((ex, i) => {
                const target = formatTarget(ex, ex.measurement, units);

                return (
                  <li className={'min-w-0'} key={ex.id}>
                    <div
                      className={'flex flex-wrap items-center gap-x-2 gap-y-1'}
                    >
                      <span
                        className={
                          'w-4 shrink-0 text-xs tabular-nums text-zinc-400'
                        }
                      >
                        {i + 1}
                        {'.\r'}
                      </span>
                      <span className={'min-w-0 text-sm font-medium'}>
                        {ex.exerciseName}
                        {ex.variant ? (
                          <span className={'ml-1.5 font-normal text-zinc-500'}>
                            {ex.variant}
                          </span>
                        ) : null}
                      </span>
                      {target ? (
                        <span
                          className={
                            'rounded-md border border-zinc-300/80 bg-white/70 px-1.5 py-0.5 text-xs font-semibold tabular-nums dark:border-white/15 dark:bg-white/5'
                          }
                        >
                          {target}
                        </span>
                      ) : null}
                    </div>
                    <div
                      className={
                        'space-y-0.5 pl-6 text-xs text-zinc-500 dark:text-zinc-400'
                      }
                    >
                      {ex.restSeconds !== null && (
                        <p className={'flex items-center gap-1.5'}>
                          <Hourglass className={'h-3 w-3 shrink-0'} />
                          {t('training.view.rest', {
                            time: formatSeconds(ex.restSeconds, {
                              ...units,
                              minutes: t('training.units.min'),
                              m: t('training.units.m'),
                            }),
                          })}
                        </p>
                      )}
                      {ex.progressionTarget.trim() ? (
                        <p className={'flex items-center gap-1.5'}>
                          <TrendingUp className={'h-3 w-3 shrink-0'} />
                          {ex.progressionTarget.trim()}
                        </p>
                      ) : null}
                      {ex.notes.trim() ? (
                        <p className={'italic'}>{ex.notes.trim()}</p>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>
        ))}
      </div>

      <footer
        className={'border-t border-zinc-200/80 px-4 py-3 dark:border-white/10'}
      >
        {savedId ? (
          <Link
            to={`/plans/${encodeURIComponent(savedId)}`}
            className={
              'flex h-12 items-center justify-center gap-2 rounded-xl bg-zinc-900 text-sm font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white'
            }
          >
            <Check className={'h-4 w-4'} />
            {t('chat.proposedPlan.open')}
          </Link>
        ) : (
          <button
            disabled={saving || !onSave}
            onClick={onSave}
            type={'button'}
            className={
              'flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-zinc-900 text-sm font-semibold text-white transition-colors hover:bg-zinc-800 disabled:cursor-wait disabled:opacity-70 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white'
            }
          >
            {saving ? (
              <Loader2 className={'h-4 w-4 animate-spin'} />
            ) : (
              <Dumbbell className={'h-4 w-4'} />
            )}
            {saving
              ? t('chat.proposedPlan.saving')
              : t('chat.proposedPlan.save')}
          </button>
        )}
      </footer>
    </article>
  );
};
