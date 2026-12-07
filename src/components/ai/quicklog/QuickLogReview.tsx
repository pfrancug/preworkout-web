import type { QuickLogReviewProps } from './types';
import type { QuickLogPick } from '@lib/quickLog';

import { ExercisePicker } from '@components/training/ExercisePicker';
import { Badge } from '@components/ui/badge';
import { Card, CardContent } from '@components/ui/card';
import { useExercises } from '@hooks/useExercises';
import { entryKey, setsSummary } from '@lib/quickLog';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { QuickLogEntryRow } from './QuickLogEntryRow';

/** Parsed workout: items with their sets and the exercise each name became. */
export const QuickLogReview = ({
  result,
  picks,
  aliases,
  onPick,
  onAddAliasChange,
}: QuickLogReviewProps) => {
  const { t } = useTranslation();
  const { exercises, byId } = useExercises();
  const [pickerFor, setPickerFor] = useState<string | null>(null);
  const { workout } = result;
  const units = {
    reps: t('training.units.reps'),
    seconds: t('training.units.seconds'),
    minutes: t('training.quickLog.minutes'),
    rest: t('training.quickLog.rest'),
  };
  const groupLabels = new Map<string, string>();
  for (const e of workout.exercises) {
    if (e.groupId && !groupLabels.has(e.groupId)) {
      groupLabels.set(e.groupId, String.fromCharCode(65 + groupLabels.size));
    }
  }

  return (
    <div className={'space-y-3'}>
      <p className={'text-sm'}>
        <span className={'font-medium'}>{workout.date}</span>
        {workout.durationMin !== null &&
          ` · ${t('training.quickLog.duration', { minutes: workout.durationMin })}`}
        {workout.title && ` · ${workout.title}`}
      </p>

      {result.warnings.length > 0 && (
        <ul className={'list-disc pl-5 text-xs text-amber-600'}>
          {result.warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}

      {workout.exercises.map((exercise, index) => {
        const entries = result.entries
          .filter((e) => e.exerciseIndex === index)
          .sort((a, b) => a.position - b.position);

        return (
          <Card className={'gap-2 py-3'} key={exercise.id}>
            <CardContent className={'space-y-2 px-3'}>
              <div className={'flex flex-wrap items-center gap-2 text-sm'}>
                <span
                  className={'text-muted-foreground'}
                >{`${index + 1}.`}</span>
                {exercise.groupId && (
                  <Badge variant={'secondary'}>
                    {t('training.workouts.superset', {
                      label: groupLabels.get(exercise.groupId),
                    })}
                  </Badge>
                )}
                {exercise.sequence.length > 0 && (
                  <Badge variant={'secondary'}>
                    {t('training.workouts.sequence')}
                  </Badge>
                )}
                <span className={'font-medium'}>
                  {setsSummary(exercise.sets, units)}
                </span>
                {exercise.notes && (
                  <span className={'text-muted-foreground'}>
                    {exercise.notes}
                  </span>
                )}
              </div>

              {entries.map((entry) => {
                const key = entryKey(entry);

                return (
                  <QuickLogEntryRow
                    addAlias={!!aliases[key]}
                    byId={byId}
                    entry={entry}
                    exercises={exercises}
                    key={key}
                    onAddAliasChange={(v) => onAddAliasChange(key, v)}
                    onOpenPicker={() => setPickerFor(key)}
                    onPick={(p) => onPick(key, p)}
                    pick={picks[key]}
                  />
                );
              })}
            </CardContent>
          </Card>
        );
      })}

      <ExercisePicker
        onOpenChange={(open) => !open && setPickerFor(null)}
        open={pickerFor !== null}
        onSelect={(exercise) => {
          if (pickerFor) {
            const pick: QuickLogPick = { id: exercise.id, name: exercise.name };
            onPick(pickerFor, pick);
          }
          setPickerFor(null);
        }}
      />
    </div>
  );
};
