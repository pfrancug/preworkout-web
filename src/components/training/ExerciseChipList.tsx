import type { ExerciseChipListProps } from './types';

import { cn } from '@lib/utils';
import { Fragment } from 'react';

import { ExerciseRefChip } from './ExerciseRefChip';

/** Comma separated exercise names of a workout, each with its exercise card. */
export const ExerciseChipList = ({
  ids,
  names,
  byId,
  className,
}: ExerciseChipListProps) => (
  <span
    className={cn(
      'flex flex-wrap items-center gap-x-1 gap-y-0.5 text-xs text-muted-foreground',
      className,
    )}
  >
    {ids.map((id, i) => {
      const exercise = byId.get(id);

      return (
        <Fragment key={`${id}-${i}`}>
          {exercise ? (
            <ExerciseRefChip
              byId={byId}
              className={'font-medium'}
              exercise={exercise}
            />
          ) : (
            <span>{names[i] ?? id}</span>
          )}
          {i < ids.length - 1 && <span aria-hidden>{','}</span>}
        </Fragment>
      );
    })}
  </span>
);
