import type { ProgressionChainProps } from './types';

import { ArrowRight } from 'lucide-react';

import { ExerciseRefChip } from './ExerciseRefChip';

/** "easier -> this -> harder" from the prev/next links. */
export const ProgressionChain = ({
  exercise,
  byId,
  onNavigate,
}: ProgressionChainProps) => {
  const prev = exercise.prevExerciseId
    ? byId.get(exercise.prevExerciseId)
    : undefined;
  const next = exercise.nextExerciseId
    ? byId.get(exercise.nextExerciseId)
    : undefined;
  if (!prev && !next) {
    return null;
  }

  const link = (target: typeof prev) =>
    target &&
    (onNavigate ? (
      <button
        className={'cursor-pointer underline-offset-2 hover:underline'}
        type={'button'}
        onClick={(e) => {
          e.stopPropagation();
          onNavigate(target);
        }}
      >
        {target.name}
      </button>
    ) : (
      <ExerciseRefChip
        byId={byId}
        className={'bg-transparent px-0 font-normal text-muted-foreground'}
        exercise={target}
      />
    ));

  return (
    <div
      className={
        'flex min-w-0 flex-nowrap items-center gap-1 overflow-hidden text-xs text-muted-foreground'
      }
    >
      {link(prev)}

      {prev && <ArrowRight className={'h-3 w-3'} />}

      <span className={'min-w-0 truncate font-medium text-foreground'}>
        {exercise.name}
      </span>

      {next && <ArrowRight className={'h-3 w-3'} />}

      {link(next)}
    </div>
  );
};
