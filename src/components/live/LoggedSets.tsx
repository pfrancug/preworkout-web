import type { IWorkoutSet } from '@lib/api';

import { MIDDLE_DOT } from '@constants/display';
import { formatSet } from '@lib/training';
import { formatSeconds } from '@lib/workoutView';
import { Pencil } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface LoggedSetsProps {
  sets: IWorkoutSet[];
  onEdit: (setIndex: number) => void;
}

/** Sets already logged for the exercise; tap one to edit or delete it. */
export const LoggedSets = ({ sets, onEdit }: LoggedSetsProps) => {
  const { t } = useTranslation();
  const units = {
    reps: t('training.units.reps'),
    seconds: t('training.units.seconds'),
    minutes: t('training.units.min'),
    kg: t('training.units.kg'),
    m: t('training.units.m'),
  };

  if (sets.length === 0) {
    return null;
  }

  return (
    <div className={'space-y-1.5'}>
      <p className={'text-xs font-medium text-muted-foreground uppercase'}>
        {t('training.live.loggedSets')}
      </p>
      <ol className={'space-y-1.5'}>
        {sets.map((set, i) => {
          const parts = [
            formatSet(set, units) || t('training.live.emptySet'),
            set.rpe !== null ? `RPE ${set.rpe}` : null,
            set.rir !== null ? `RIR ${set.rir}` : null,
            set.restSeconds !== null
              ? t('training.live.restTaken', {
                  time: formatSeconds(set.restSeconds, units),
                })
              : null,
            set.isWarmup ? t('training.fields.warmup') : null,
          ].filter(Boolean);

          return (
            <li key={i}>
              <button
                onClick={() => onEdit(i)}
                type={'button'}
                className={
                  'flex min-h-12 w-full items-center gap-3 rounded-xl border bg-card px-3 py-2 text-left transition-colors hover:bg-accent active:bg-accent'
                }
              >
                <span
                  className={
                    'flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/15 text-sm font-semibold text-primary tabular-nums'
                  }
                >
                  {i + 1}
                </span>
                <span className={'min-w-0 flex-1'}>
                  <span
                    className={'block text-base font-semibold tabular-nums'}
                  >
                    {parts.join(` ${MIDDLE_DOT} `)}
                  </span>
                  {set.notes.trim() && (
                    <span
                      className={
                        'block truncate text-xs text-muted-foreground italic'
                      }
                    >
                      {set.notes.trim()}
                    </span>
                  )}
                </span>
                <Pencil className={'size-4 shrink-0 text-muted-foreground'} />
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
};
