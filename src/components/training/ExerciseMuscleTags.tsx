import type { IExercise } from '@lib/api';

import { Badge } from '@components/ui/badge';
import { MIDDLE_DOT } from '@constants/display';
import { cn } from '@lib/utils';
import { Dumbbell } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import {
  classifyToken,
  splitExerciseMuscles,
} from '../../../shared/exerciseTokens';

interface ExerciseMuscleTagsProps {
  exercise: IExercise;
  /** Compact single-line meta for the library list. */
  compact?: boolean;
  /** Labeled text rows (hover / summary card). */
  dense?: boolean;
  className?: string;
}

const join = (parts: string[]): string => parts.join(` ${MIDDLE_DOT} `);

const visibleEquipment = (equipment: string[]): string[] =>
  equipment.filter((token) => classifyToken(token) === 'equipment');

/** Primary (Główne) vs secondary (Pomocnicze) muscle tags; equipment stays separate. */
export const ExerciseMuscleTags = ({
  exercise,
  compact = false,
  dense = false,
  className,
}: ExerciseMuscleTagsProps) => {
  const { t } = useTranslation();
  const { primary, secondary, unsplit } = splitExerciseMuscles(exercise);
  const muscles = exercise.muscles.filter(Boolean);
  const equipment = visibleEquipment(exercise.equipment);

  if (compact) {
    if (muscles.length === 0 && equipment.length === 0) {
      return null;
    }
    const muscleTitle = unsplit
      ? join(muscles)
      : [
          primary.length
            ? `${t('training.exercises.musclesMain')}: ${join(primary)}`
            : '',
          secondary.length
            ? `${t('training.exercises.musclesSecondary')}: ${join(secondary)}`
            : '',
        ]
          .filter(Boolean)
          .join('  |  ');
    const title = [
      muscleTitle,
      equipment.length
        ? `${t('training.fields.equipment')}: ${join(equipment)}`
        : '',
    ]
      .filter(Boolean)
      .join('  |  ');

    return (
      <span className={cn('min-w-0 truncate text-xs', className)} title={title}>
        {muscles.length > 0 ? (
          unsplit ? (
            <span className={'text-muted-foreground'}>{join(muscles)}</span>
          ) : (
            <>
              <span className={'font-medium text-foreground'}>
                {join(primary)}
              </span>
              {secondary.length > 0 ? (
                <span className={'text-muted-foreground'}>
                  {` ${MIDDLE_DOT} ${join(secondary)}`}
                </span>
              ) : null}
            </>
          )
        ) : null}
        {equipment.length > 0 ? (
          <span className={'text-muted-foreground/80'}>
            {muscles.length > 0 ? (
              <span className={'mx-1 text-border'}>{MIDDLE_DOT}</span>
            ) : null}
            <Dumbbell
              aria-hidden
              className={'mr-0.5 mb-px inline size-3 align-middle opacity-70'}
            />
            {join(equipment)}
          </span>
        ) : null}
      </span>
    );
  }

  if (dense) {
    if (muscles.length === 0 && equipment.length === 0) {
      return null;
    }
    const row = (label: string, tokens: string[], heavy = false) =>
      tokens.length > 0 ? (
        <p>
          <span className={'text-muted-foreground'}>{`${label}: `}</span>
          <span className={heavy ? 'font-medium' : undefined}>
            {tokens.join(', ')}
          </span>
        </p>
      ) : null;

    return (
      <div className={cn('space-y-0.5', className)}>
        {unsplit ? (
          row(t('training.fields.muscles'), muscles)
        ) : (
          <>
            {row(t('training.exercises.musclesMain'), primary, true)}
            {row(t('training.exercises.musclesSecondary'), secondary)}
          </>
        )}
        {row(t('training.fields.equipment'), equipment)}
      </div>
    );
  }

  if (muscles.length === 0 && equipment.length === 0) {
    return null;
  }

  const group = (
    label: string,
    tokens: string[],
    variant: 'default' | 'secondary' | 'outline',
    muted = false,
  ) =>
    tokens.length > 0 ? (
      <div className={'space-y-1'}>
        <p className={'text-xs font-medium text-muted-foreground'}>{label}</p>
        <div className={'flex flex-wrap gap-1'}>
          {tokens.map((token) => (
            <Badge
              className={cn(muted && 'font-normal text-muted-foreground')}
              key={`${label}-${token}`}
              variant={variant}
            >
              {token}
            </Badge>
          ))}
        </div>
      </div>
    ) : null;

  return (
    <div className={cn('space-y-3', className)}>
      {unsplit ? (
        group(t('training.fields.muscles'), muscles, 'secondary')
      ) : (
        <>
          {group(t('training.exercises.musclesMain'), primary, 'default')}
          {group(
            t('training.exercises.musclesSecondary'),
            secondary,
            'outline',
            true,
          )}
        </>
      )}
      {group(t('training.fields.equipment'), equipment, 'outline', true)}
    </div>
  );
};
