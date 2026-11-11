import type { PlanDayViewProps, PlanExerciseViewProps } from './types';

import { Button } from '@components/ui/button';
import { formatTarget } from '@lib/training';
import { cn } from '@lib/utils';
import { ChevronDown, Play } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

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
    <div className={'flex items-baseline gap-2 py-1'}>
      <span
        className={'w-4 shrink-0 text-xs text-muted-foreground tabular-nums'}
      >
        {n}
        {'.'}
      </span>
      <span className={'min-w-0 flex-1 truncate text-[14px]'}>
        {byId.get(item.exerciseId)?.name ?? item.exerciseId}
        {item.variant ? (
          <span
            className={'text-muted-foreground'}
          >{` · ${item.variant}`}</span>
        ) : null}
      </span>
      {target ? (
        <span
          className={
            'max-w-[45%] shrink-0 truncate text-xs font-medium tabular-nums text-muted-foreground'
          }
        >
          {target}
        </span>
      ) : null}
    </div>
  );
};

/** Read-only plan day: compact header, exercises expand on tap. */
export const PlanDayView = ({
  day,
  byId,
  onLog,
  onStart,
}: PlanDayViewProps) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const count = day.exercises.length;

  return (
    <div className={'rounded-xl border border-border/50'}>
      <div className={'flex items-center gap-1 pr-1.5'}>
        <button
          className={
            'flex min-w-0 flex-1 items-center gap-2 px-3 py-2.5 text-left'
          }
          onClick={() => setOpen((value) => !value)}
          type={'button'}
        >
          <ChevronDown
            className={cn(
              'size-4 shrink-0 text-muted-foreground transition-transform',
              open && 'rotate-180',
            )}
          />
          <span className={'min-w-0 flex-1 truncate text-[15px] font-medium'}>
            {day.name}
            {day.week !== null ? (
              <span className={'font-normal text-muted-foreground'}>
                {` · ${t('training.fields.week')} ${day.week}`}
              </span>
            ) : null}
          </span>
          <span
            className={'shrink-0 text-xs text-muted-foreground tabular-nums'}
          >
            {t('training.plans.exercisesCount', { count })}
          </span>
        </button>
        {onStart && count > 0 && (
          <Button
            aria-label={t('training.live.startDay')}
            className={'h-8 w-8 shrink-0'}
            onClick={onStart}
            size={'icon'}
            variant={'ghost'}
          >
            <Play className={'h-4 w-4'} />
          </Button>
        )}
      </div>
      {open && (
        <div className={'border-t border-border/40 px-3 py-2'}>
          {day.notes.trim() ? (
            <p className={'mb-1.5 text-xs text-muted-foreground italic'}>
              {day.notes.trim()}
            </p>
          ) : null}
          {count === 0 ? (
            <p className={'text-xs text-muted-foreground'}>
              {t('training.plans.noExercises')}
            </p>
          ) : (
            day.exercises.map((item, i) => (
              <PlanExerciseView
                byId={byId}
                item={item}
                key={item.id}
                n={i + 1}
              />
            ))
          )}
          {onLog && (
            <button
              className={'mt-1.5 text-xs font-medium text-primary'}
              onClick={onLog}
              type={'button'}
            >
              {t('training.plans.logDay')}
            </button>
          )}
        </div>
      )}
    </div>
  );
};
