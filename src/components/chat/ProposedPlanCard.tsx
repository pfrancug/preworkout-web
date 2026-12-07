import type { IProposedTrainingPlan } from '@lib/api';

import { Button } from '@components/ui/button';
import { EM_DASH } from '@constants/display';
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
        'mt-3 w-full max-w-lg overflow-hidden rounded-2xl border border-border bg-card text-card-foreground shadow-sm',
        className,
      )}
    >
      <header className={'border-b border-border px-4 py-3'}>
        <p
          className={
            'text-[10px] font-semibold tracking-[0.18em] text-muted-foreground uppercase'
          }
        >
          {t('chat.proposedPlan.label')}
        </p>
        <h2 className={'mt-1 text-lg font-semibold tracking-tight'}>
          {plan.name}
        </h2>
        <p className={'mt-1 text-xs text-muted-foreground'}>
          {t('chat.proposedPlan.meta', {
            days: dayCount,
            weeks: plan.weeks ?? EM_DASH,
          })}
        </p>
        {plan.goal.trim() ? (
          <p className={'mt-2 text-sm leading-snug text-foreground/80'}>
            {plan.goal}
          </p>
        ) : null}
        {plan.rationale.trim() ? (
          <p
            className={
              'mt-2 text-sm leading-relaxed text-muted-foreground italic'
            }
          >
            {plan.rationale}
          </p>
        ) : null}
      </header>

      <div className={'divide-y divide-border'}>
        {plan.days.map((day) => (
          <section className={'px-4 py-3'} key={day.id}>
            <div
              className={'mb-2 flex flex-wrap items-baseline gap-x-2 gap-y-0.5'}
            >
              <h3 className={'text-sm font-semibold'}>{day.name}</h3>
              {day.week !== null && (
                <span
                  className={
                    'text-[11px] font-medium tracking-wide text-muted-foreground uppercase'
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
                          'w-4 shrink-0 text-xs tabular-nums text-muted-foreground'
                        }
                      >
                        {i + 1}
                        {'.\r'}
                      </span>
                      <span className={'min-w-0 text-sm font-medium'}>
                        {ex.exerciseName}
                        {ex.variant ? (
                          <span
                            className={
                              'ml-1.5 font-normal text-muted-foreground'
                            }
                          >
                            {ex.variant}
                          </span>
                        ) : null}
                      </span>
                      {target ? (
                        <span
                          className={
                            'rounded-md border border-border bg-muted px-1.5 py-0.5 text-xs font-semibold tabular-nums'
                          }
                        >
                          {target}
                        </span>
                      ) : null}
                    </div>
                    <div
                      className={
                        'space-y-0.5 pl-6 text-xs text-muted-foreground'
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

      <footer className={'border-t border-border px-4 py-3'}>
        {savedId ? (
          <Button asChild className={'h-12 w-full'}>
            <Link to={`/plans/${encodeURIComponent(savedId)}`}>
              <Check className={'h-4 w-4'} />
              {t('chat.proposedPlan.open')}
            </Link>
          </Button>
        ) : (
          <Button
            className={'h-12 w-full'}
            disabled={saving || !onSave}
            onClick={onSave}
          >
            {saving ? (
              <Loader2 className={'h-4 w-4 animate-spin'} />
            ) : (
              <Dumbbell className={'h-4 w-4'} />
            )}
            {saving
              ? t('chat.proposedPlan.saving')
              : t('chat.proposedPlan.save')}
          </Button>
        )}
      </footer>
    </article>
  );
};
