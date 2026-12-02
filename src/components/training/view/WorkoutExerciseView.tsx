import type { WorkoutExerciseViewProps } from './types';

import {
  commonRest,
  formatClock,
  formatSeconds,
  isSessionBlock,
} from '@lib/workoutView';
import { ArrowRight } from 'lucide-react';
import { Fragment, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { SetChip } from './SetChip';

/** Compact read-only exercise: one summary line, details on demand. */
export const WorkoutExerciseView = ({
  item,
  n,
  byId,
  units,
  target,
}: WorkoutExerciseViewProps) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const ids = item.sequence.length > 1 ? item.sequence : [item.exerciseId];
  const session = isSessionBlock(item);
  const rest = commonRest(item);
  const sessionNote = (item.sets[0]?.notes ?? '').trim() || item.notes.trim();
  const exerciseNote = item.notes.trim();
  // iOS stores a session comment on the single set and also copies it to the
  // exercise; it is shown once in the session summary, not again as a set note.
  const showExerciseNote = Boolean(
    exerciseNote && !(session && sessionNote === exerciseNote),
  );
  const sessionParts = session
    ? [
        t('training.view.session'),
        formatClock(item.sets[0]?.durationSeconds ?? 0),
        item.sets[0]?.attempts
          ? t('training.view.attempts', { count: item.sets[0].attempts })
          : null,
        sessionNote || null,
      ].filter(Boolean)
    : [];
  const summary = session
    ? sessionParts.join(' · ')
    : item.sets
        .map((set) => {
          if (set.steps?.length) {
            return set.steps
              .map((step) =>
                step.reps !== null
                  ? String(step.reps)
                  : step.holdSeconds !== null
                    ? `${step.holdSeconds}${units.seconds}`
                    : step.durationSeconds !== null
                      ? formatSeconds(step.durationSeconds, units)
                      : '–',
              )
              .join('/');
          }

          return set.reps !== null
            ? String(set.reps)
            : set.holdSeconds
              ? `${set.holdSeconds}${units.seconds}`
              : set.durationSeconds
                ? formatSeconds(set.durationSeconds, units)
                : '–';
        })
        .join(', ');
  const extra =
    showExerciseNote ||
    target ||
    rest ||
    item.sets.some(
      (s) =>
        s.notes.trim() ||
        s.weightKg ||
        s.rpe !== null ||
        (s.steps?.length ?? 0) > 0,
    );

  return (
    <div>
      <button
        className={'flex w-full items-baseline gap-2 py-1 text-left'}
        onClick={() => extra && setOpen((value) => !value)}
        type={'button'}
      >
        <span
          className={'w-4 shrink-0 text-xs text-muted-foreground tabular-nums'}
        >
          {n}
          {'.'}
        </span>
        <span className={'min-w-0 flex-1 truncate text-[14px] font-medium'}>
          {ids.map((id, i) => (
            <Fragment key={`${id}-${i}`}>
              {i > 0 && (
                <ArrowRight
                  className={
                    'mx-0.5 inline size-3 align-[-1px] text-muted-foreground'
                  }
                />
              )}
              {byId.get(id)?.name ?? id}
            </Fragment>
          ))}
          {item.variant ? (
            <span className={'font-normal text-muted-foreground'}>
              {` · ${item.variant}`}
            </span>
          ) : null}
        </span>
        <span
          className={
            'max-w-[42%] shrink-0 truncate text-xs tabular-nums text-muted-foreground'
          }
        >
          {item.sets.length === 0 ? t('training.view.noSets') : summary}
        </span>
      </button>
      {open && extra && (
        <div className={'space-y-1.5 pb-2 pl-6'}>
          {showExerciseNote ? (
            <p className={'text-xs text-muted-foreground italic'}>
              {exerciseNote}
            </p>
          ) : null}
          {target ? (
            <p className={'text-xs text-muted-foreground'}>
              {t('training.view.target', { target })}
            </p>
          ) : null}
          {!session &&
            item.sets.some(
              (s) =>
                s.weightKg ||
                s.rpe !== null ||
                s.notes.trim() ||
                (s.steps?.length ?? 0) > 0,
            ) && (
              <div className={'flex flex-wrap gap-1.5'}>
                {item.sets.map((set, i) => (
                  <SetChip key={i} n={i + 1} set={set} units={units} />
                ))}
              </div>
            )}
          {rest ? (
            <p className={'text-xs text-muted-foreground'}>
              {t('training.view.rest', { time: formatSeconds(rest, units) })}
            </p>
          ) : null}
        </div>
      )}
    </div>
  );
};
