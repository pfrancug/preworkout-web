import type { PlanExerciseRowProps } from './types';

import { Button } from '@components/ui/button';
import { Input } from '@components/ui/input';
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { ExerciseBadges } from './ExerciseBadges';
import { ExerciseRefChip } from './ExerciseRefChip';
import { Field } from './Field';
import { NumberField } from './NumberField';
import { TermTooltip } from './TermTooltip';
import { VariantSelect } from './VariantSelect';

/** One exercise of a plan day with its targets. */
export const PlanExerciseRow = ({
  index,
  count,
  item,
  exercise,
  byId,
  onChange,
  onRemove,
  onMove,
}: PlanExerciseRowProps) => {
  const { t } = useTranslation();
  const patch = (values: Partial<typeof item>) =>
    onChange({ ...item, ...values });
  const isHold = exercise?.measurement === 'hold';

  return (
    <div className={'space-y-2 rounded-md border bg-muted/30 p-3'}>
      <div className={'flex flex-wrap items-start justify-between gap-2'}>
        <div className={'space-y-1'}>
          <span className={'flex items-center gap-1 text-sm font-medium'}>
            {index + 1}
            {'.'}
            {exercise ? (
              <ExerciseRefChip byId={byId} exercise={exercise} />
            ) : (
              item.exerciseId
            )}
          </span>

          {exercise && <ExerciseBadges showMeasurement exercise={exercise} />}
        </div>

        <div className={'flex items-center gap-1'}>
          <Button
            aria-label={t('training.workouts.moveUp')}
            disabled={index === 0}
            onClick={() => onMove(-1)}
            size={'icon'}
            variant={'ghost'}
          >
            <ArrowUp className={'h-4 w-4'} />
          </Button>

          <Button
            aria-label={t('training.workouts.moveDown')}
            disabled={index === count - 1}
            onClick={() => onMove(1)}
            size={'icon'}
            variant={'ghost'}
          >
            <ArrowDown className={'h-4 w-4'} />
          </Button>

          <Button
            aria-label={t('training.workouts.removeExercise')}
            className={'text-destructive'}
            onClick={onRemove}
            size={'icon'}
            variant={'ghost'}
          >
            <Trash2 className={'h-4 w-4'} />
          </Button>
        </div>
      </div>

      <VariantSelect
        exercise={exercise}
        onChange={(variant) => patch({ variant })}
        value={item.variant}
      />

      <div className={'flex flex-wrap items-end gap-2'}>
        <Field label={t('training.fields.sets')}>
          <NumberField
            integer
            ariaLabel={t('training.fields.sets')}
            onChange={(targetSets) => patch({ targetSets })}
            value={item.targetSets}
          />
        </Field>

        {isHold ? (
          <>
            <Field
              label={`${t('training.fields.hold')} ${t('training.fields.min')}`}
            >
              <NumberField
                ariaLabel={`${t('training.fields.hold')} ${t('training.fields.min')}`}
                onChange={(targetHoldMin) => patch({ targetHoldMin })}
                value={item.targetHoldMin}
              />
            </Field>

            <Field
              label={`${t('training.fields.hold')} ${t('training.fields.max')}`}
            >
              <NumberField
                ariaLabel={`${t('training.fields.hold')} ${t('training.fields.max')}`}
                onChange={(targetHoldMax) => patch({ targetHoldMax })}
                value={item.targetHoldMax}
              />
            </Field>
          </>
        ) : (
          <>
            <Field
              label={`${t('training.fields.reps')} ${t('training.fields.min')}`}
            >
              <NumberField
                integer
                ariaLabel={`${t('training.fields.reps')} ${t('training.fields.min')}`}
                onChange={(targetRepsMin) => patch({ targetRepsMin })}
                value={item.targetRepsMin}
              />
            </Field>

            <Field
              label={`${t('training.fields.reps')} ${t('training.fields.max')}`}
            >
              <NumberField
                integer
                ariaLabel={`${t('training.fields.reps')} ${t('training.fields.max')}`}
                onChange={(targetRepsMax) => patch({ targetRepsMax })}
                value={item.targetRepsMax}
              />
            </Field>
          </>
        )}

        <Field label={t('training.fields.targetWeight')}>
          <NumberField
            ariaLabel={t('training.fields.targetWeight')}
            onChange={(targetWeightKg) => patch({ targetWeightKg })}
            step={'0.5'}
            value={item.targetWeightKg}
          />
        </Field>

        <Field
          className={'flex w-14 flex-col gap-0.5'}
          label={
            <TermTooltip term={'rpe'}>
              {t('training.fields.targetRpe')}
            </TermTooltip>
          }
        >
          <NumberField
            ariaLabel={t('training.fields.targetRpe')}
            step={'0.5'}
            value={item.targetRpe}
            onChange={(targetRpe) =>
              patch({
                targetRpe: targetRpe === null ? null : Math.min(targetRpe, 10),
              })
            }
          />
        </Field>

        <Field label={t('training.fields.rest')}>
          <NumberField
            integer
            ariaLabel={t('training.fields.rest')}
            onChange={(restSeconds) => patch({ restSeconds })}
            value={item.restSeconds}
          />
        </Field>

        <Field
          className={'flex min-w-40 flex-1 flex-col gap-0.5'}
          label={t('training.fields.progressionTarget')}
        >
          <Input
            aria-label={t('training.fields.progressionTarget')}
            className={'h-8 px-2 text-sm'}
            onChange={(e) => patch({ progressionTarget: e.target.value })}
            value={item.progressionTarget}
          />
        </Field>
      </div>

      <Input
        aria-label={t('training.fields.notes')}
        className={'h-8 text-sm'}
        onChange={(e) => patch({ notes: e.target.value })}
        placeholder={t('training.fields.notes')}
        value={item.notes}
      />
    </div>
  );
};
