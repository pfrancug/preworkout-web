import type { INutritionSummary } from '@lib/api';
import type { TFunction } from 'i18next';

import { EM_DASH } from '@constants/display';

/** "On target (±10% of 2200 kcal): 64% of logged days" or a hint to set a goal. */
export const nutritionGoalLine = (
  nutrition: INutritionSummary,
  t: TFunction,
): string | null => {
  if (nutrition.goalChanges > 0 && nutrition.withinGoalPct.kcal !== null) {
    return t('dashboard.analytics.withinGoalHistory', {
      pct: nutrition.withinGoalPct.kcal,
      count: nutrition.goalChanges,
    });
  }
  if (!nutrition.goal?.kcal) {
    return t('dashboard.analytics.noGoal');
  }
  if (nutrition.withinGoalPct.kcal === null) {
    return null;
  }

  return t('dashboard.analytics.withinGoal', {
    goal: nutrition.goal.kcal,
    pct: nutrition.withinGoalPct.kcal,
  });
};

/** Macro adherence, only when at least one macro goal is saved. */
export const macrosGoalLine = (
  nutrition: INutritionSummary,
  t: TFunction,
): string | null => {
  const { protein, fat, carbs } = nutrition.withinGoalPct;
  if (protein === null && fat === null && carbs === null) {
    return null;
  }
  const show = (v: number | null) => (v === null ? EM_DASH : String(v));

  return t('dashboard.analytics.macrosWithinGoal', {
    protein: show(protein),
    fat: show(fat),
    carbs: show(carbs),
  });
};
