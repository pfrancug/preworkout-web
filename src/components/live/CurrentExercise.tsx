import type { IExercise } from '@lib/api';
import type { ILiveExercise } from '@lib/live/session';

import { ExerciseRefChip } from '@components/training/ExerciseRefChip';
import { Badge } from '@components/ui/badge';
import { Button } from '@components/ui/button';
import { MINUS, RIGHT_ARROW } from '@constants/display';
import { REST_STEP_SECONDS } from '@lib/live/session';
import { formatTarget } from '@lib/training';
import { cn } from '@lib/utils';
import { Hourglass } from 'lucide-react';
import { Fragment } from 'react';
import { useTranslation } from 'react-i18next';

import { formatClock } from './format';

interface CurrentExerciseProps {
  exercise: ILiveExercise;
  index: number;
  count: number;
  byId: Map<string, IExercise>;
  groupLabel: string | null;
  onRestChange: (seconds: number) => void;
}

/** Current exercise: name card(s), target, set x / y with dots, rest setting. */
export const CurrentExercise = ({
  exercise: e,
  index,
  count,
  byId,
  groupLabel,
  onRestChange,
}: CurrentExerciseProps) => {
  const { t } = useTranslation();
  const ids =
    e.item.sequence.length > 1 ? e.item.sequence : [e.item.exerciseId];
  const counted = byId.get(ids[ids.length - 1]);
  const logged = e.item.sets.length;
  const total = Math.max(e.plannedSets, logged);
  const setNo = Math.min(logged + 1, total);
  const units = {
    reps: t('training.units.reps'),
    seconds: t('training.units.seconds'),
    kg: t('training.units.kg'),
  };
  const target =
    e.target && counted
      ? formatTarget(e.target, counted.measurement, units)
      : '';

  return (
    <section className={'space-y-3'}>
      <div
        className={
          'flex flex-wrap items-center gap-2 text-xs text-muted-foreground'
        }
      >
        <span className={'font-medium uppercase tabular-nums'}>
          {t('training.live.exerciseOf', { n: index + 1, total: count })}
        </span>
        {groupLabel && (
          <Badge variant={'secondary'}>
            {t('training.live.supersetLabel', { label: groupLabel })}
          </Badge>
        )}
        {ids.length > 1 && (
          <Badge variant={'secondary'}>{t('training.workouts.sequence')}</Badge>
        )}
        {e.item.variant && <Badge variant={'outline'}>{e.item.variant}</Badge>}
      </div>

      <h2
        className={
          'flex flex-wrap items-center gap-x-2 gap-y-1 text-2xl leading-tight font-bold'
        }
      >
        {ids.map((id, i) => {
          const ex = byId.get(id);

          return (
            <Fragment key={`${id}-${i}`}>
              {i > 0 && (
                <span className={'text-muted-foreground'}>{RIGHT_ARROW}</span>
              )}
              {ex ? (
                <ExerciseRefChip
                  byId={byId}
                  className={'text-2xl font-bold'}
                  exercise={ex}
                />
              ) : (
                <span>{id}</span>
              )}
            </Fragment>
          );
        })}
      </h2>

      <p className={'text-base font-semibold tabular-nums'}>
        {target ? (
          <span>
            {t('training.live.target')}
            {': '}
            <span className={'text-primary'}>{target}</span>
          </span>
        ) : (
          <span className={'text-muted-foreground'}>
            {t('training.live.noTarget')}
          </span>
        )}
      </p>

      <div className={'flex items-center gap-3'}>
        <span className={'text-lg font-semibold tabular-nums'}>
          {t('training.live.setOf', { n: setNo, total })}
        </span>
        <div aria-hidden className={'flex flex-wrap gap-1.5'}>
          {Array.from({ length: total }, (_, i) => (
            <span
              key={i}
              className={cn(
                'size-3 rounded-full border border-primary transition-colors',
                i < logged
                  ? 'bg-primary'
                  : i === logged
                    ? 'bg-primary/30'
                    : 'bg-transparent',
              )}
            />
          ))}
        </div>
      </div>

      <div className={'flex items-center gap-2'}>
        <Hourglass className={'size-4 text-muted-foreground'} />
        <span className={'flex-1 text-sm text-muted-foreground'}>
          {t('training.live.restSetting', { time: formatClock(e.restSeconds) })}
        </span>
        <Button
          aria-label={t('training.live.restSettingMinus')}
          className={'h-12 min-w-12 rounded-xl tabular-nums'}
          disabled={e.restSeconds <= 0}
          variant={'secondary'}
          onClick={() =>
            onRestChange(Math.max(0, e.restSeconds - REST_STEP_SECONDS))
          }
        >
          {`${MINUS}${REST_STEP_SECONDS}`}
        </Button>
        <Button
          aria-label={t('training.live.restSettingPlus')}
          className={'h-12 min-w-12 rounded-xl tabular-nums'}
          variant={'secondary'}
          onClick={() =>
            onRestChange(Math.min(3600, e.restSeconds + REST_STEP_SECONDS))
          }
        >
          {`+${REST_STEP_SECONDS}`}
        </Button>
      </div>
    </section>
  );
};
