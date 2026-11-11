import type { ExerciseSummaryProps } from './types';

import { MIDDLE_DOT } from '@constants/display';
import { exercisePagePath } from '@lib/exerciseLinks';
import { ArrowLeft, ArrowRight, BookOpen } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import { ExerciseLinks } from './ExerciseLinks';

const DESCRIPTION_CHARS = 320;
const VARIANTS_SHOWN = 4;
const LINKS_SHOWN = 4;

/** Body of the exercise card: what the Exercises page shows, compact. */
export const ExerciseSummary = ({ exercise, byId }: ExerciseSummaryProps) => {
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
  const row = (label: string, value: string) => (
    <p>
      <span className={'text-muted-foreground'}>{`${label}: `}</span>
      {value}
    </p>
  );

  return (
    <div className={'space-y-2 text-xs'}>
      <div className={'space-y-0.5'}>
        <p className={'text-sm font-semibold'}>{exercise.name}</p>
        <p className={'text-muted-foreground'}>
          {kind.join(` ${MIDDLE_DOT} `)}
        </p>
      </div>

      {description && <p className={'leading-snug'}>{description}</p>}

      <div className={'space-y-0.5'}>
        {exercise.muscles.length > 0 &&
          row(t('training.fields.muscles'), exercise.muscles.join(', '))}
        {exercise.equipment.length > 0 &&
          row(t('training.fields.equipment'), exercise.equipment.join(', '))}
        {exercise.aliases.length > 0 &&
          row(
            t('training.exercises.aliases.title'),
            exercise.aliases.join(', '),
          )}
        {exercise.variants.length > 0 &&
          row(
            t('training.fields.variants'),
            exercise.variants.slice(0, VARIANTS_SHOWN).join(', ') +
              (exercise.variants.length > VARIANTS_SHOWN ? ', …' : ''),
          )}
      </div>

      {(prev || next) && (
        <div className={'space-y-0.5'}>
          {prev && (
            <p className={'flex items-center gap-1'}>
              <ArrowLeft className={'h-3 w-3 shrink-0 text-muted-foreground'} />
              <span className={'text-muted-foreground'}>
                {`${t('training.exerciseCard.easier')}: `}
              </span>
              {prev.name}
            </p>
          )}
          {next && (
            <p className={'flex items-center gap-1'}>
              <ArrowRight
                className={'h-3 w-3 shrink-0 text-muted-foreground'}
              />
              <span className={'text-muted-foreground'}>
                {`${t('training.exerciseCard.harder')}: `}
              </span>
              {next.name}
            </p>
          )}
        </div>
      )}

      <div className={'space-y-0.5'}>
        <p className={'font-medium'}>{t('training.exerciseCard.examples')}</p>
        <ExerciseLinks exercise={exercise} limit={LINKS_SHOWN} />
      </div>

      <Link
        to={exercisePagePath(exercise.id)}
        className={
          'flex items-center gap-1 border-t pt-2 font-medium text-primary underline-offset-2 hover:underline focus-visible:underline focus-visible:outline-none'
        }
      >
        <BookOpen className={'h-3.5 w-3.5'} />
        {t('training.exerciseCard.openInLibrary')}
      </Link>
    </div>
  );
};
