import type { QuickLogEntryRowProps } from './types';

import { ExerciseRefChip } from '@components/training/ExerciseRefChip';
import { Button } from '@components/ui/button';
import { Checkbox } from '@components/ui/checkbox';
import { aliasProblem } from '@lib/exerciseAliases';
import { normalizeExerciseName } from '@lib/exerciseRefs';
import { effectiveEntry } from '@lib/quickLog';
import { AlertTriangle, Check, Library, Undo2, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';

/** One written exercise name: what it matched, or pick / skip it. */
export const QuickLogEntryRow = ({
  entry,
  pick,
  addAlias,
  byId,
  exercises,
  onPick,
  onAddAliasChange,
  onOpenPicker,
}: QuickLogEntryRowProps) => {
  const { t } = useTranslation();
  const eff = effectiveEntry(entry, pick);
  const exercise = eff.id ? byId.get(eff.id) : undefined;
  const differs =
    !!exercise &&
    normalizeExerciseName(exercise.name) !==
      normalizeExerciseName(entry.written);
  const problem = exercise
    ? aliasProblem(exercises, exercise, entry.written)
    : null;
  const canAlias = !!exercise && differs && !problem;
  const status = eff.skipped
    ? 'skipped'
    : !exercise
      ? 'unmatched'
      : pick
        ? 'picked'
        : entry.match === 'search'
          ? 'guessed'
          : 'matched';

  return (
    <div className={'space-y-1.5 rounded-md border px-3 py-2 text-sm'}>
      <div className={'flex flex-wrap items-center gap-2'}>
        {status === 'unmatched' || status === 'guessed' ? (
          <AlertTriangle className={'h-4 w-4 text-amber-500'} />
        ) : status === 'skipped' ? (
          <X className={'h-4 w-4 text-muted-foreground'} />
        ) : (
          <Check className={'h-4 w-4 text-primary'} />
        )}

        <span className={'text-muted-foreground'}>{`„${entry.written}”`}</span>

        <span className={'text-muted-foreground'}>{'→'}</span>

        {exercise ? (
          <ExerciseRefChip byId={byId} exercise={exercise} />
        ) : (
          <span
            className={
              eff.skipped
                ? 'text-muted-foreground line-through'
                : 'font-medium text-amber-600'
            }
          >
            {eff.skipped
              ? t('training.quickLog.skipped')
              : t('training.quickLog.unmatched')}
          </span>
        )}

        {entry.match === 'alias' && !pick && (
          <span className={'text-xs text-muted-foreground'}>
            {t('training.quickLog.viaAlias')}
          </span>
        )}

        {status === 'guessed' && (
          <span className={'text-xs text-amber-600'}>
            {t('training.quickLog.guessed')}
          </span>
        )}

        <div className={'ml-auto flex flex-wrap gap-1'}>
          <Button onClick={onOpenPicker} size={'sm'} variant={'ghost'}>
            <Library className={'mr-1 h-4 w-4'} />
            {exercise
              ? t('training.quickLog.change')
              : t('training.quickLog.choose')}
          </Button>

          {pick ? (
            <Button
              onClick={() => onPick(undefined)}
              size={'sm'}
              variant={'ghost'}
            >
              <Undo2 className={'mr-1 h-4 w-4'} />
              {t('training.quickLog.undo')}
            </Button>
          ) : (
            <Button
              onClick={() => onPick('skip')}
              size={'sm'}
              variant={'ghost'}
            >
              <X className={'mr-1 h-4 w-4'} />
              {t('training.quickLog.skip')}
            </Button>
          )}
        </div>
      </div>

      {!exercise && !eff.skipped && entry.candidates.length > 0 && (
        <div className={'flex flex-wrap items-center gap-1'}>
          <span className={'text-xs text-muted-foreground'}>
            {t('training.quickLog.suggestions')}
          </span>
          {entry.candidates.slice(0, 5).map((c) => (
            <Button
              className={'h-7'}
              key={c.id}
              onClick={() => onPick(c)}
              size={'sm'}
              variant={'outline'}
            >
              {c.name}
            </Button>
          ))}
        </div>
      )}

      {exercise && differs && (
        <label className={'flex items-center gap-2 text-xs'}>
          <Checkbox
            checked={addAlias && canAlias}
            disabled={!canAlias}
            onCheckedChange={(v) => onAddAliasChange(v === true)}
          />
          {t('training.quickLog.addAlias', {
            alias: entry.written,
            name: exercise.name,
          })}
          {problem && (
            <span className={'text-muted-foreground'}>
              {problem.reason === 'taken'
                ? `(${t('training.exercises.aliases.taken', { name: problem.name })})`
                : `(${t(`training.exercises.aliases.${problem.reason}`)})`}
            </span>
          )}
        </label>
      )}
    </div>
  );
};
