import type { PlanDayViewProps, PlanExerciseViewProps } from './types';

import { Badge } from '@components/ui/badge';
import { Button } from '@components/ui/button';
import { Card, CardContent } from '@components/ui/card';
import { formatTarget } from '@lib/training';
import { formatSeconds } from '@lib/workoutView';
import { Dumbbell, Hourglass, Play, TrendingUp } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { ExerciseName } from './ExerciseName';

const PlanExerciseView = ({ item, n, byId }: PlanExerciseViewProps) => {
  const { t } = useTranslation();
  const units = {
    reps: t('training.units.reps'),
    seconds: t('training.units.seconds'),
    minutes: t('training.units.min'),
    kg: t('training.units.kg'),
    m: t('training.units.m'),
  };
  const exercise = byId.get(item.exerciseId);
  const target = exercise
    ? formatTarget(item, exercise.measurement, units)
    : '';

  return (
    <div className={'space-y-1'}>
      <div className={'flex flex-wrap items-center gap-2'}>
        <span className={'w-5 text-sm text-muted-foreground tabular-nums'}>
          {n}
          {'.'}
        </span>
        <ExerciseName byId={byId} id={item.exerciseId} />
        {item.variant && <Badge variant={'outline'}>{item.variant}</Badge>}
        {target && (
          <span
            className={
              'rounded-md border bg-muted/40 px-2 py-0.5 text-sm font-semibold tabular-nums'
            }
          >
            {target}
          </span>
        )}
      </div>

      <div className={'space-y-1 pl-7 text-xs text-muted-foreground'}>
        {item.restSeconds !== null && (
          <p className={'flex items-center gap-1.5'}>
            <Hourglass className={'h-3.5 w-3.5'} />
            {t('training.view.rest', {
              time: formatSeconds(item.restSeconds, units),
            })}
          </p>
        )}
        {item.progressionTarget.trim() && (
          <p className={'flex items-center gap-1.5'}>
            <TrendingUp className={'h-3.5 w-3.5'} />
            {item.progressionTarget.trim()}
          </p>
        )}
        {item.notes.trim() && <p className={'italic'}>{item.notes.trim()}</p>}
      </div>
    </div>
  );
};

/** Read-only plan day: name, week, exercises with targets. */
export const PlanDayView = ({
  day,
  byId,
  onLog,
  onStart,
}: PlanDayViewProps) => {
  const { t } = useTranslation();

  return (
    <Card className={'gap-3 py-4'}>
      <CardContent className={'space-y-3 px-4'}>
        <div className={'flex flex-wrap items-center justify-between gap-2'}>
          <div className={'flex flex-wrap items-center gap-2'}>
            <span className={'font-medium'}>{day.name}</span>
            {day.week !== null && (
              <Badge variant={'secondary'}>
                {`${t('training.fields.week')} ${day.week}`}
              </Badge>
            )}
          </div>
          <div className={'flex flex-wrap gap-2'}>
            {onLog && (
              <Button onClick={onLog} size={'sm'} variant={'secondary'}>
                <Dumbbell className={'mr-2 h-4 w-4'} />
                {t('training.plans.logDay')}
              </Button>
            )}
            {onStart && day.exercises.length > 0 && (
              <Button onClick={onStart} size={'sm'}>
                <Play className={'mr-2 h-4 w-4'} />
                {t('training.live.startDay')}
              </Button>
            )}
          </div>
        </div>

        {day.notes.trim() && (
          <p className={'text-sm text-muted-foreground italic'}>
            {day.notes.trim()}
          </p>
        )}

        {day.exercises.length === 0 ? (
          <p className={'text-sm text-muted-foreground'}>
            {t('training.plans.noExercises')}
          </p>
        ) : (
          <div className={'space-y-3'}>
            {day.exercises.map((item, i) => (
              <PlanExerciseView
                byId={byId}
                item={item}
                key={item.id}
                n={i + 1}
              />
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
};
