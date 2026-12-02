import type { WorkoutExerciseCardProps } from './types';

import { Badge } from '@components/ui/badge';
import { Button } from '@components/ui/button';
import { Card, CardContent } from '@components/ui/card';
import { Input } from '@components/ui/input';
import { emptySet, formatTarget, setFromTarget } from '@lib/training';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Plus,
  Target,
  Trash2,
} from 'lucide-react';
import { Fragment } from 'react';
import { useTranslation } from 'react-i18next';

import { ExerciseBadges } from './ExerciseBadges';
import { ExerciseRefChip } from './ExerciseRefChip';
import { SetRow } from './SetRow';
import { TermText } from './TermText';
import { VariantSelect } from './VariantSelect';

/** One exercise of a workout session: variant, plan target, sets. */
export const WorkoutExerciseCard = ({
  index,
  count,
  item,
  exercise,
  target,
  onChange,
  onRemove,
  onMove,
  sequenceIds,
  groupLabel,
  byId,
}: WorkoutExerciseCardProps) => {
  const { t } = useTranslation();
  const units = {
    reps: t('training.units.reps'),
    seconds: t('training.units.seconds'),
    kg: t('training.units.kg'),
  };

  const isSession = item.kind === 'session';

  const addSet = () => {
    const last = item.sets[item.sets.length - 1];
    const next = last
      ? { ...last, notes: '', isWarmup: false }
      : target
        ? setFromTarget(target)
        : emptySet();
    onChange({ ...item, sets: [...item.sets, next] });
  };

  return (
    <Card className={'gap-3 py-4'}>
      <CardContent className={'space-y-3 px-4'}>
        <div className={'flex flex-wrap items-start justify-between gap-2'}>
          <div className={'space-y-1'}>
            <div className={'flex flex-wrap items-center gap-2'}>
              <span className={'text-sm text-muted-foreground'}>
                {index + 1}
                {'.'}
              </span>

              <span className={'flex flex-wrap items-center gap-1'}>
                {(sequenceIds && sequenceIds.length > 1
                  ? sequenceIds
                  : [item.exerciseId]
                ).map((id, i) => {
                  const ex = byId.get(id);

                  return (
                    <Fragment key={`${id}-${i}`}>
                      {i > 0 && (
                        <ArrowRight
                          className={'h-3.5 w-3.5 text-muted-foreground'}
                        />
                      )}
                      {ex ? (
                        <ExerciseRefChip byId={byId} exercise={ex} />
                      ) : (
                        <span className={'font-medium'}>{id}</span>
                      )}
                    </Fragment>
                  );
                })}
              </span>

              {groupLabel && (
                <Badge variant={'secondary'}>
                  {t('training.workouts.superset', { label: groupLabel })}
                </Badge>
              )}

              {sequenceIds && sequenceIds.length > 1 && (
                <Badge variant={'secondary'}>
                  {t('training.workouts.sequence')}
                </Badge>
              )}
            </div>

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

        {target && exercise && (
          <div
            className={
              'flex flex-wrap items-center gap-2 rounded-md bg-primary/10 px-3 py-1.5 text-xs'
            }
          >
            <Target className={'h-3.5 w-3.5 text-primary'} />
            <span className={'font-medium'}>
              {t('training.workouts.target')}
              {':'}
            </span>
            <span>
              <TermText
                text={formatTarget(target, exercise.measurement, units)}
              />
            </span>
            {target.progressionTarget && (
              <span className={'text-muted-foreground'}>
                {'('}
                {target.progressionTarget}
                {')'}
              </span>
            )}
          </div>
        )}

        <div className={'flex flex-wrap items-center gap-2'}>
          <VariantSelect
            exercise={exercise}
            onChange={(variant) => onChange({ ...item, variant })}
            value={item.variant}
          />

          {!isSession && (
            <Input
              aria-label={t('training.fields.notes')}
              className={'h-8 flex-1 text-sm'}
              onChange={(e) => onChange({ ...item, notes: e.target.value })}
              placeholder={t('training.fields.notes')}
              value={item.notes}
            />
          )}
        </div>

        <div className={'space-y-1.5'}>
          {item.sets.map((set, setIndex) => (
            <SetRow
              // Sets have no ids; NumberField re-syncs when values shift
              byId={byId}
              exercise={exercise}
              index={setIndex}
              key={setIndex}
              sequenceIds={sequenceIds}
              set={set}
              onChange={(updated) =>
                onChange({
                  ...item,
                  // Keep the exercise note in sync, as iOS does when finishing a session.
                  notes: isSession ? updated.notes : item.notes,
                  sets: item.sets.map((s, i) => (i === setIndex ? updated : s)),
                })
              }
              onRemove={() =>
                onChange({
                  ...item,
                  sets: item.sets.filter((_, i) => i !== setIndex),
                })
              }
            />
          ))}
        </div>

        <Button onClick={addSet} size={'sm'} variant={'outline'}>
          <Plus className={'mr-1 h-4 w-4'} />
          {t('training.workouts.addSet')}
        </Button>
      </CardContent>
    </Card>
  );
};
