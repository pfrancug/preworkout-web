import type { PlanDayCardProps } from './types';

import { Button } from '@components/ui/button';
import { Card, CardContent } from '@components/ui/card';
import { Input } from '@components/ui/input';
import { emptyPlanExercise, moveItem } from '@lib/training';
import { ArrowDown, ArrowUp, NotebookPen, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ExercisePicker } from './ExercisePicker';
import { Field } from './Field';
import { NumberField } from './NumberField';
import { PlanExerciseRow } from './PlanExerciseRow';

/** One training day of a plan: name, week, exercises with targets. */
export const PlanDayCard = ({
  index,
  count,
  day,
  byId,
  onLog,
  onChange,
  onRemove,
  onMove,
}: PlanDayCardProps) => {
  const { t } = useTranslation();
  const [pickerOpen, setPickerOpen] = useState(false);
  const setExercises = (exercises: typeof day.exercises) =>
    onChange({ ...day, exercises });

  return (
    <Card className={'py-4'}>
      <CardContent className={'space-y-3 px-4'}>
        <div className={'flex flex-wrap items-end gap-2'}>
          <Field
            className={'flex min-w-40 flex-1 flex-col gap-0.5'}
            label={t('training.fields.dayName')}
          >
            <Input
              aria-label={t('training.fields.dayName')}
              className={'h-9'}
              maxLength={120}
              onChange={(e) => onChange({ ...day, name: e.target.value })}
              value={day.name}
            />
          </Field>

          <Field label={t('training.fields.week')}>
            <NumberField
              integer
              ariaLabel={t('training.fields.week')}
              className={'h-9'}
              onChange={(week) => onChange({ ...day, week })}
              placeholder={t('training.fields.everyWeek')}
              value={day.week}
            />
          </Field>

          <div className={'flex items-center gap-1'}>
            {onLog && (
              <Button onClick={onLog} size={'sm'} variant={'secondary'}>
                <NotebookPen className={'mr-1 h-4 w-4'} />
                {t('training.plans.logDay')}
              </Button>
            )}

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
              aria-label={t('training.plans.removeDay')}
              className={'text-destructive'}
              onClick={onRemove}
              size={'icon'}
              variant={'ghost'}
            >
              <Trash2 className={'h-4 w-4'} />
            </Button>
          </div>
        </div>

        <Input
          aria-label={t('training.fields.notes')}
          className={'h-8 text-sm'}
          onChange={(e) => onChange({ ...day, notes: e.target.value })}
          placeholder={t('training.fields.notes')}
          value={day.notes}
        />

        {day.exercises.length === 0 && (
          <p className={'text-sm text-muted-foreground'}>
            {t('training.plans.noExercises')}
          </p>
        )}

        <div className={'space-y-2'}>
          {day.exercises.map((item, i) => (
            <PlanExerciseRow
              byId={byId}
              count={day.exercises.length}
              exercise={byId.get(item.exerciseId)}
              index={i}
              item={item}
              key={item.id}
              onMove={(dir) => setExercises(moveItem(day.exercises, i, dir))}
              onChange={(updated) =>
                setExercises(
                  day.exercises.map((e) => (e.id === updated.id ? updated : e)),
                )
              }
              onRemove={() =>
                setExercises(day.exercises.filter((e) => e.id !== item.id))
              }
            />
          ))}
        </div>

        <Button
          onClick={() => setPickerOpen(true)}
          size={'sm'}
          variant={'outline'}
        >
          <Plus className={'mr-1 h-4 w-4'} />
          {t('training.plans.addExercise')}
        </Button>

        <ExercisePicker
          onOpenChange={setPickerOpen}
          open={pickerOpen}
          onSelect={(exercise) => {
            setExercises([...day.exercises, emptyPlanExercise(exercise)]);
            setPickerOpen(false);
          }}
        />
      </CardContent>
    </Card>
  );
};
