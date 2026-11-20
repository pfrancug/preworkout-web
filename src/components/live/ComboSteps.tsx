import type { IExercise, IWorkoutSet, IWorkoutSetStep } from '@lib/api';

import { cn } from '@lib/utils';
import { Minus, Play, Plus, Square } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import {
  adjustStepValue,
  type ComboStepField,
  fieldForMeasurement,
  formatSetSteps,
  formatStepValue,
} from '../../../shared/workoutSets';

const stepDelta = (field: ComboStepField): number => (field === 'reps' ? 1 : 5);

interface ComboStepListProps {
  steps: IWorkoutSetStep[];
  byId: Map<string, IExercise>;
  onChange: (steps: IWorkoutSetStep[]) => void;
  /** Optional live seconds overlay for a step being timed. */
  runningIndex?: number | null;
  runningSeconds?: number | null;
  onToggleTimer?: (index: number, field: ComboStepField) => void;
  className?: string;
}

/** One row per combo movement: name + value + −/+ (and a timer on holds). */
export const ComboStepList = ({
  steps,
  byId,
  onChange,
  runningIndex,
  runningSeconds,
  onToggleTimer,
  className,
}: ComboStepListProps) => {
  const { t } = useTranslation();

  const patch = (index: number, step: IWorkoutSetStep) =>
    onChange(steps.map((item, i) => (i === index ? step : item)));

  return (
    <div className={cn('flex w-full max-w-sm flex-col gap-2', className)}>
      {steps.map((step, index) => {
        const exercise = byId.get(step.exerciseId);
        const field = fieldForMeasurement(exercise?.measurement ?? 'reps');
        const running = runningIndex === index;
        const value = running
          ? `${Math.max(0, Math.round(runningSeconds ?? 0))}s`
          : formatStepValue(step);
        const timed = field !== 'reps' && !!onToggleTimer;

        return (
          <div
            key={`${step.exerciseId}-${index}`}
            className={
              'lv-glass flex items-center gap-2 rounded-2xl px-3 py-2.5'
            }
          >
            <div className={'min-w-0 flex-1'}>
              <p className={'truncate text-[15px] font-semibold leading-tight'}>
                {exercise?.name ?? step.exerciseId}
              </p>
              <p
                className={'lv-caps mt-0.5 text-[10px] text-[var(--lv-muted)]'}
              >
                {field === 'reps'
                  ? t('training.live.u.reps')
                  : t('training.units.seconds')}
              </p>
            </div>
            <div className={'flex items-center gap-1.5'}>
              <button
                aria-label={t('training.live.less')}
                type={'button'}
                className={
                  'lv-press grid size-10 place-items-center rounded-full bg-white/8 text-white'
                }
                onClick={() =>
                  patch(index, adjustStepValue(step, field, -stepDelta(field)))
                }
              >
                <Minus className={'size-4'} />
              </button>
              <span
                className={
                  'lv-num w-14 text-center text-[22px] font-extrabold tabular-nums'
                }
              >
                {value}
              </span>
              <button
                aria-label={t('training.live.more')}
                type={'button'}
                className={
                  'lv-press grid size-10 place-items-center rounded-full bg-white/8 text-white'
                }
                onClick={() =>
                  patch(index, adjustStepValue(step, field, stepDelta(field)))
                }
              >
                <Plus className={'size-4'} />
              </button>
              {timed && (
                <button
                  onClick={() => onToggleTimer(index, field)}
                  type={'button'}
                  aria-label={
                    running
                      ? t('training.live.stopTimer')
                      : t('training.live.startTimer')
                  }
                  className={
                    'lv-press grid size-10 place-items-center rounded-full bg-white/8 text-white'
                  }
                >
                  {running ? (
                    <Square className={'size-3.5 fill-white'} />
                  ) : (
                    <Play className={'size-3.5 fill-white'} />
                  )}
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};

interface ComboSetPillsProps {
  sets: IWorkoutSet[];
  onEdit: (setIndex: number) => void;
}

/** Logged combo sets as compact "1 / 5 / 1" chips. */
export const ComboSetPills = ({ sets, onEdit }: ComboSetPillsProps) => {
  if (sets.length === 0) {
    return null;
  }

  return (
    <div className={'flex flex-wrap justify-center gap-1.5'}>
      {sets.map((set, index) => (
        <button
          key={index}
          onClick={() => onEdit(index)}
          type={'button'}
          className={
            'lv-press flex items-center gap-1.5 rounded-full bg-[var(--lv-lime)]/15 px-2.5 py-1 text-[13px] font-semibold text-[var(--lv-lime)]'
          }
        >
          <span className={'text-[11px] opacity-70'}>{index + 1}</span>
          <span className={'lv-num'}>
            {formatSetSteps(set) ?? formatStepValue(set)}
          </span>
        </button>
      ))}
    </div>
  );
};
