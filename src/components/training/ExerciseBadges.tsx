import type { ExerciseBadgesProps } from './types';

import { Badge } from '@components/ui/badge';
import { DIFFICULTY_BADGE_CLASS } from '@constants/training';
import { useTranslation } from 'react-i18next';

export const ExerciseBadges = ({
  exercise,
  showMeasurement = false,
}: ExerciseBadgesProps) => {
  const { t } = useTranslation();

  return (
    <div className={'flex flex-wrap items-center gap-1'}>
      <Badge variant={'secondary'}>
        {t(`training.categories.${exercise.category}`)}
      </Badge>

      {exercise.difficulty && (
        <Badge
          className={DIFFICULTY_BADGE_CLASS[exercise.difficulty]}
          variant={'outline'}
        >
          {t(`training.difficulty.${exercise.difficulty}`)}
        </Badge>
      )}

      {showMeasurement && (
        <Badge variant={'outline'}>
          {t(`training.measurement.${exercise.measurement}`)}
        </Badge>
      )}

      {exercise.isCustom && (
        <Badge variant={'outline'}>{t('training.exercises.custom')}</Badge>
      )}

      {exercise.archived && (
        <Badge variant={'outline'}>{t('training.exercises.archived')}</Badge>
      )}
    </div>
  );
};
