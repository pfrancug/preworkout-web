import type { SetRowProps } from './types';
import type { AssistanceType } from '@lib/api';

import { Button } from '@components/ui/button';
import { Checkbox } from '@components/ui/checkbox';
import { Input } from '@components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@components/ui/select';
import { ASSISTANCE_TYPES } from '@constants/training';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import {
  applyStepsToSet,
  fieldForMeasurement,
  stepsForEditing,
} from '../../../shared/workoutSets';
import { Field } from './Field';
import { NumberField } from './NumberField';
import { TermTooltip } from './TermTooltip';

/** One set: inputs depend on the exercise's measurement type. */
export const SetRow = ({
  index,
  set,
  exercise,
  onChange,
  onRemove,
  sequenceIds,
  byId,
}: SetRowProps) => {
  const { t } = useTranslation();
  const measurement = exercise?.measurement ?? 'reps';
  const sequence = sequenceIds ?? [];
  const isCombo = sequence.length > 1 && byId;
  const patch = (values: Partial<typeof set>) =>
    onChange(
      isCombo
        ? applyStepsToSet({ ...set, ...values }, sequence)
        : { ...set, ...values },
    );
  const steps = isCombo
    ? stepsForEditing(
        sequence,
        set,
        (id) => byId.get(id)?.measurement ?? 'reps',
      )
    : [];

  return (
    <div
      className={
        'flex flex-wrap items-end gap-2 rounded-md border bg-muted/30 px-2 py-1.5'
      }
    >
      <span
        className={'w-5 self-center text-center text-xs text-muted-foreground'}
      >
        {index + 1}
      </span>

      {isCombo &&
        steps.map((step, stepIndex) => {
          const stepExercise = byId.get(step.exerciseId);
          const field = fieldForMeasurement(
            stepExercise?.measurement ?? 'reps',
          );
          const label = stepExercise?.name ?? step.exerciseId;

          return (
            <Field key={`${step.exerciseId}-${stepIndex}`} label={label}>
              <NumberField
                ariaLabel={label}
                integer={field !== 'holdSeconds'}
                value={step[field]}
                onChange={(value) => {
                  const next = steps.map((item, i) =>
                    i === stepIndex ? { ...item, [field]: value } : item,
                  );
                  onChange(applyStepsToSet({ ...set, steps: next }, sequence));
                }}
              />
            </Field>
          );
        })}

      {!isCombo &&
        (measurement === 'reps' || measurement === 'reps_weight') && (
          <Field label={t('training.fields.reps')}>
            <NumberField
              integer
              ariaLabel={t('training.fields.reps')}
              onChange={(reps) => patch({ reps })}
              value={set.reps}
            />
          </Field>
        )}

      {!isCombo && measurement === 'hold' && (
        <Field label={t('training.fields.hold')}>
          <NumberField
            ariaLabel={t('training.fields.hold')}
            onChange={(holdSeconds) => patch({ holdSeconds })}
            value={set.holdSeconds}
          />
        </Field>
      )}

      {!isCombo && measurement === 'distance_time' && (
        <>
          <Field label={t('training.fields.distance')}>
            <NumberField
              ariaLabel={t('training.fields.distance')}
              onChange={(distanceM) => patch({ distanceM })}
              value={set.distanceM}
            />
          </Field>

          <Field label={t('training.fields.time')}>
            <NumberField
              integer
              ariaLabel={t('training.fields.time')}
              onChange={(durationSeconds) => patch({ durationSeconds })}
              value={set.durationSeconds}
            />
          </Field>
        </>
      )}

      {/* Timed block (e.g. a 45-minute skill session from the quick log) */}
      {measurement !== 'distance_time' && set.durationSeconds !== null && (
        <Field label={t('training.fields.time')}>
          <NumberField
            integer
            ariaLabel={t('training.fields.time')}
            onChange={(durationSeconds) => patch({ durationSeconds })}
            value={set.durationSeconds}
          />
        </Field>
      )}

      {measurement !== 'distance_time' && (
        <Field label={t('training.fields.weight')}>
          <NumberField
            ariaLabel={t('training.fields.weight')}
            onChange={(weightKg) => patch({ weightKg })}
            step={'0.5'}
            value={set.weightKg}
          />
        </Field>
      )}

      <Field
        className={'flex w-24 flex-col gap-0.5'}
        label={t('training.fields.assistance')}
      >
        <Select
          onValueChange={(v) => patch({ assistance: v as AssistanceType })}
          value={set.assistance}
        >
          <SelectTrigger
            aria-label={t('training.fields.assistance')}
            className={'h-8 px-2 text-xs'}
          >
            <SelectValue />
          </SelectTrigger>

          <SelectContent>
            {ASSISTANCE_TYPES.map((a) => (
              <SelectItem key={a} value={a}>
                {t(`training.assistance.${a}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>

      {set.assistance !== 'none' && (
        <Field
          className={'flex w-28 flex-col gap-0.5'}
          label={t('training.fields.assistanceNote')}
        >
          <Input
            aria-label={t('training.fields.assistanceNote')}
            className={'h-8 px-2 text-sm'}
            onChange={(e) => patch({ assistanceNote: e.target.value })}
            value={set.assistanceNote}
          />
        </Field>
      )}

      <Field
        className={'flex w-14 flex-col gap-0.5'}
        label={
          <TermTooltip term={'rpe'}>{t('training.fields.rpe')}</TermTooltip>
        }
      >
        <NumberField
          ariaLabel={t('training.fields.rpe')}
          step={'0.5'}
          value={set.rpe}
          onChange={(rpe) =>
            patch({ rpe: rpe === null ? null : Math.min(rpe, 10) })
          }
        />
      </Field>

      <Field
        className={'flex w-14 flex-col gap-0.5'}
        label={
          <TermTooltip term={'rir'}>{t('training.fields.rir')}</TermTooltip>
        }
      >
        <NumberField
          integer
          ariaLabel={t('training.fields.rir')}
          value={set.rir}
          onChange={(rir) =>
            patch({ rir: rir === null ? null : Math.min(rir, 10) })
          }
        />
      </Field>

      <Field label={t('training.fields.rest')}>
        <NumberField
          integer
          ariaLabel={t('training.fields.rest')}
          onChange={(restSeconds) => patch({ restSeconds })}
          value={set.restSeconds}
        />
      </Field>

      <Field
        className={'flex min-w-28 flex-1 flex-col gap-0.5'}
        label={t('training.fields.notes')}
      >
        <Input
          aria-label={t('training.fields.notes')}
          className={'h-8 px-2 text-sm'}
          onChange={(e) => patch({ notes: e.target.value })}
          value={set.notes}
        />
      </Field>

      <label
        className={
          'flex h-8 items-center gap-1.5 self-end text-xs text-muted-foreground'
        }
      >
        <Checkbox
          checked={set.isWarmup}
          onCheckedChange={(checked) => patch({ isWarmup: checked === true })}
        />
        {t('training.fields.warmup')}
      </label>

      <Button
        aria-label={t('training.workouts.removeSet')}
        className={'h-8 w-8 self-end'}
        onClick={onRemove}
        size={'icon'}
        variant={'ghost'}
      >
        <X className={'h-4 w-4'} />
      </Button>
    </div>
  );
};
