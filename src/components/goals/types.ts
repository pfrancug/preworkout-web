import type { INutritionGoal } from '@lib/api';

export interface GoalPreset {
  label: string;
  kcal: number;
}

export interface NutritionGoalCardProps {
  /** kcal suggestions from the calculator */
  presets: GoalPreset[];
  /** Body weight for the macro suggestion */
  weightKg: number;
}

export interface NutritionGoalFormProps extends NutritionGoalCardProps {
  initial: INutritionGoal | null;
}

export type GoalField = 'kcal' | 'protein' | 'fat' | 'carbs';
