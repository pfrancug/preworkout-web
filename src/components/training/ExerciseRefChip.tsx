import type { ExerciseRefChipProps } from './types';

import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@components/ui/tooltip';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';

const DESCRIPTION_CHARS = 220;

/** Exercise name from the library (English) with its details on hover / focus. */
export const ExerciseRefChip = ({ exercise, byId }: ExerciseRefChipProps) => {
  const { t } = useTranslation();
  const prev = exercise.prevExerciseId
    ? byId.get(exercise.prevExerciseId)
    : undefined;
  const next = exercise.nextExerciseId
    ? byId.get(exercise.nextExerciseId)
    : undefined;
  const kind = [
    t(`training.categories.${exercise.category}`),
    t(`training.modality.${exercise.modality}`),
    exercise.difficulty ? t(`training.difficulty.${exercise.difficulty}`) : '',
  ].filter(Boolean);
  const description =
    exercise.description.length > DESCRIPTION_CHARS
      ? `${exercise.description.slice(0, DESCRIPTION_CHARS).trimEnd()}…`
      : exercise.description;

  return (
    <TooltipProvider delayDuration={150}>
      <Tooltip>
        <TooltipTrigger asChild>
          <span
            tabIndex={0}
            className={
              'not-prose inline-flex cursor-help items-center rounded-sm bg-primary/10 px-1 font-semibold text-primary outline-none hover:bg-primary/20 focus-visible:ring-2 focus-visible:ring-ring/50'
            }
          >
            {exercise.name}
          </span>
        </TooltipTrigger>

        <TooltipContent
          className={'max-w-sm space-y-1.5 py-2 text-left'}
          side={'top'}
          sideOffset={4}
        >
          <p className={'text-sm font-semibold'}>{exercise.name}</p>

          <p className={'opacity-80'}>{kind.join(' · ')}</p>

          {exercise.aliases.length > 0 && (
            <p>
              <span className={'opacity-70'}>
                {`${t('training.exercises.aliases.tooltip')}: `}
              </span>
              {exercise.aliases.join(', ')}
            </p>
          )}

          {exercise.muscles.length > 0 && (
            <p>
              <span className={'opacity-70'}>
                {`${t('training.fields.muscles')}: `}
              </span>
              {exercise.muscles.join(', ')}
            </p>
          )}

          {exercise.equipment.length > 0 && (
            <p>
              <span className={'opacity-70'}>
                {`${t('training.fields.equipment')}: `}
              </span>
              {exercise.equipment.join(', ')}
            </p>
          )}

          {(prev || next) && (
            <div className={'space-y-0.5'}>
              {prev && (
                <p className={'flex items-center gap-1'}>
                  <ArrowLeft className={'h-3 w-3 shrink-0'} />
                  <span className={'opacity-70'}>
                    {`${t('training.fields.prev')}: `}
                  </span>
                  {prev.name}
                </p>
              )}

              {next && (
                <p className={'flex items-center gap-1'}>
                  <ArrowRight className={'h-3 w-3 shrink-0'} />
                  <span className={'opacity-70'}>
                    {`${t('training.fields.next')}: `}
                  </span>
                  {next.name}
                </p>
              )}
            </div>
          )}

          {description && <p className={'opacity-90'}>{description}</p>}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
};
