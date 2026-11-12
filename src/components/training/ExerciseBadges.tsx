import type { ExerciseBadgesProps } from './types';

import { Badge } from '@components/ui/badge';
import { DIFFICULTY_BADGE_CLASS } from '@constants/training';
import { cn } from '@lib/utils';
import { useTranslation } from 'react-i18next';

export const ExerciseBadges = ({
  exercise,
  showMeasurement = false,
  compact = false,
  className,
}: ExerciseBadgesProps) => {
  const { t } = useTranslation();
  const badgeClass = compact ? 'px-1.5 py-0 text-[11px] leading-4' : undefined;

  return (
    <div className={cn('flex flex-nowrap items-center gap-1', className)}>
      <Badge className={badgeClass} variant={'secondary'}>
        {t(`training.categories.${exercise.category}`)}
      </Badge>

      {exercise.difficulty && (
        <Badge
          variant={'outline'}
          className={cn(
            DIFFICULTY_BADGE_CLASS[exercise.difficulty],
            badgeClass,
          )}
        >
          {t(`training.difficulty.${exercise.difficulty}`)}
        </Badge>
      )}

      {showMeasurement && (
        <Badge className={badgeClass} variant={'outline'}>
          {t(`training.measurement.${exercise.measurement}`)}
        </Badge>
      )}

      {exercise.isCustom && (
        <Badge className={badgeClass} variant={'outline'}>
          {t('training.exercises.custom')}
        </Badge>
      )}

      {exercise.archived && (
        <Badge className={badgeClass} variant={'outline'}>
          {t('training.exercises.archived')}
        </Badge>
      )}
    </div>
  );
};
