import type { IExercise, IWorkoutSet } from '@lib/api';

import { TermTooltip } from '@components/training/TermTooltip';
import { Input } from '@components/ui/input';
import { Switch } from '@components/ui/switch';
import { useTranslation } from 'react-i18next';

import { Stepper } from './Stepper';

interface SetEntryProps {
  /** Exercise whose amount is counted (last step of a combo). */
  exercise: IExercise | undefined;
  set: IWorkoutSet;
  onChange: (set: IWorkoutSet) => void;
  /** Also edit the rest after the set (editing a logged set). */
  showRest?: boolean;
}

/** Quick entry of one set: big steppers by measurement, RPE / RIR, note. */
export const SetEntry = ({
  exercise,
  set,
  onChange,
  showRest = false,
}: SetEntryProps) => {
  const { t } = useTranslation();
  const measurement = exercise?.measurement ?? 'reps';
  const patch = (values: Partial<IWorkoutSet>) =>
    onChange({ ...set, ...values });
  const units = {
    reps: t('training.units.reps'),
    seconds: t('training.units.seconds'),
    kg: t('training.units.kg'),
    m: t('training.units.m'),
  };

  return (
    <div className={'flex flex-col gap-3'}>
      {(measurement === 'reps' || measurement === 'reps_weight') && (
        <Stepper
          integer
          ariaLabel={t('training.fields.reps')}
          label={t('training.fields.reps')}
          onChange={(reps) => patch({ reps })}
          start={8}
          step={1}
          unit={units.reps}
          value={set.reps}
        />
      )}

      {measurement === 'hold' && (
        <Stepper
          ariaLabel={t('training.live.holdSeconds')}
          label={t('training.live.holdSeconds')}
          onChange={(holdSeconds) => patch({ holdSeconds })}
          start={20}
          step={5}
          unit={units.seconds}
          value={set.holdSeconds}
        />
      )}

      {measurement === 'distance_time' && (
        <Stepper
          ariaLabel={t('training.fields.distance')}
          label={t('training.fields.distance')}
          onChange={(distanceM) => patch({ distanceM })}
          start={100}
          step={50}
          unit={units.m}
          value={set.distanceM}
        />
      )}

      {(measurement === 'distance_time' || set.durationSeconds !== null) && (
        <Stepper
          integer
          ariaLabel={t('training.live.timeSeconds')}
          label={t('training.live.timeSeconds')}
          onChange={(durationSeconds) => patch({ durationSeconds })}
          start={60}
          step={15}
          unit={units.seconds}
          value={set.durationSeconds}
        />
      )}

      {measurement !== 'distance_time' && (
        <Stepper
          ariaLabel={t('training.live.load')}
          label={t('training.live.load')}
          max={500}
          onChange={(weightKg) => patch({ weightKg })}
          size={'md'}
          start={2.5}
          step={2.5}
          unit={units.kg}
          value={set.weightKg}
        />
      )}

      <div className={'grid grid-cols-2 gap-3'}>
        <Stepper
          ariaLabel={t('training.fields.rpe')}
          max={10}
          min={1}
          onChange={(rpe) => patch({ rpe })}
          size={'md'}
          start={8}
          step={0.5}
          value={set.rpe}
          label={
            <TermTooltip term={'rpe'}>{t('training.fields.rpe')}</TermTooltip>
          }
        />

        <Stepper
          integer
          ariaLabel={t('training.fields.rir')}
          max={10}
          onChange={(rir) => patch({ rir })}
          size={'md'}
          start={2}
          step={1}
          value={set.rir}
          label={
            <TermTooltip term={'rir'}>{t('training.fields.rir')}</TermTooltip>
          }
        />
      </div>

      {showRest && (
        <Stepper
          integer
          ariaLabel={t('training.live.restAfter')}
          label={t('training.live.restAfter')}
          max={3600}
          onChange={(restSeconds) => patch({ restSeconds })}
          size={'md'}
          start={60}
          step={15}
          unit={units.seconds}
          value={set.restSeconds}
        />
      )}

      <Input
        aria-label={t('training.live.setNote')}
        className={'h-12 text-base'}
        maxLength={500}
        onChange={(e) => patch({ notes: e.target.value })}
        placeholder={t('training.live.setNotePlaceholder')}
        value={set.notes}
      />

      <label className={'flex min-h-12 items-center justify-between gap-3'}>
        <span className={'text-sm'}>{t('training.fields.warmup')}</span>
        <Switch
          checked={set.isWarmup}
          onCheckedChange={(isWarmup) => patch({ isWarmup })}
        />
      </label>
    </div>
  );
};
