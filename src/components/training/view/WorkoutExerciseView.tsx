import type { WorkoutExerciseViewProps } from './types';

import { Badge } from '@components/ui/badge';
import { commonRest, formatSeconds, isTimedSession } from '@lib/workoutView';
import { ArrowRight, Hourglass, Target, Timer } from 'lucide-react';
import { Fragment } from 'react';
import { useTranslation } from 'react-i18next';

import { ExerciseName } from './ExerciseName';
import { SetChip } from './SetChip';

/** Read-only exercise of a workout: name(s), note, sets, rest. */
export const WorkoutExerciseView = ({
  item,
  n,
  byId,
  units,
  target,
}: WorkoutExerciseViewProps) => {
  const { t } = useTranslation();
  const ids = item.sequence.length > 1 ? item.sequence : [item.exerciseId];
  const timed = isTimedSession(item);
  const rest = commonRest(item);
  const perSetRest = rest === null && item.sets.some((s) => s.restSeconds);

  return (
    <div className={'space-y-2'}>
      <div className={'flex flex-wrap items-center gap-2'}>
        <span className={'w-5 text-sm text-muted-foreground tabular-nums'}>
          {n}
          {'.'}
        </span>

        {ids.map((id, i) => (
          <Fragment key={`${id}-${i}`}>
            {i > 0 && (
              <ArrowRight className={'h-3.5 w-3.5 text-muted-foreground'} />
            )}
            <ExerciseName byId={byId} id={id} />
          </Fragment>
        ))}

        {ids.length > 1 && (
          <Badge variant={'secondary'}>{t('training.workouts.sequence')}</Badge>
        )}

        {item.variant && <Badge variant={'outline'}>{item.variant}</Badge>}
      </div>

      <div className={'space-y-2 pl-7'}>
        {item.notes.trim() && (
          <p className={'text-sm text-muted-foreground italic'}>
            {item.notes.trim()}
          </p>
        )}

        {target && (
          <p
            className={
              'flex items-center gap-1.5 text-xs text-muted-foreground'
            }
          >
            <Target className={'h-3.5 w-3.5'} />
            {t('training.view.target', { target })}
          </p>
        )}

        {timed ? (
          <div
            className={
              'inline-flex items-center gap-2 rounded-md border bg-muted/40 px-3 py-2'
            }
          >
            <Timer className={'h-5 w-5 text-primary'} />
            <span className={'text-lg font-semibold tabular-nums'}>
              {formatSeconds(item.sets[0].durationSeconds ?? 0, units)}
            </span>
            <span className={'text-xs text-muted-foreground'}>
              {t('training.view.timed')}
            </span>
            {item.sets[0].notes.trim() && (
              <span className={'text-xs text-muted-foreground italic'}>
                {item.sets[0].notes.trim()}
              </span>
            )}
          </div>
        ) : (
          <div className={'flex flex-wrap gap-2'}>
            {item.sets.map((set, i) => (
              <SetChip key={i} n={i + 1} set={set} units={units} />
            ))}
          </div>
        )}

        {(rest || perSetRest) && (
          <p
            className={
              'flex items-center gap-1.5 text-xs text-muted-foreground'
            }
          >
            <Hourglass className={'h-3.5 w-3.5'} />
            {rest
              ? t('training.view.rest', { time: formatSeconds(rest, units) })
              : t('training.view.restPerSet', {
                  times: item.sets
                    .map((s) =>
                      s.restSeconds ? formatSeconds(s.restSeconds, units) : '–',
                    )
                    .join(', '),
                })}
          </p>
        )}

        {item.sets.length === 0 && (
          <p className={'text-xs text-muted-foreground'}>
            {t('training.view.noSets')}
          </p>
        )}
      </div>
    </div>
  );
};
