import type { NutritionGoalCardProps } from './types';

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@components/ui/card';
import { Skeleton } from '@components/ui/skeleton';
import { useNutritionGoal } from '@hooks/useNutritionGoal';
import { useTranslation } from 'react-i18next';

import { GoalHistory } from './GoalHistory';
import { NutritionGoalForm } from './NutritionGoalForm';

/** Saved daily kcal / macro goal of the active person (used for adherence). */
export const NutritionGoalCard = ({
  presets,
  weightKg,
}: NutritionGoalCardProps) => {
  const { t } = useTranslation();
  const { goal, loading } = useNutritionGoal();

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('calculator.goal.title')}</CardTitle>

        <CardDescription>{t('calculator.goal.description')}</CardDescription>
      </CardHeader>

      <CardContent>
        {loading ? (
          <Skeleton className={'h-32 w-full'} />
        ) : (
          <NutritionGoalForm
            initial={goal}
            key={goal?.updatedAt ?? 'none'}
            presets={presets}
            weightKg={weightKg}
          />
        )}

        <GoalHistory />
      </CardContent>
    </Card>
  );
};
