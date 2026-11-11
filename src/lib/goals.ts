import type { INutritionGoalInput } from '@lib/api';

/** Protein / fat per kg body weight used for the macro suggestion. */
export const PROTEIN_G_PER_KG = 1.8;
export const FAT_G_PER_KG = 0.8;
const KCAL_PER_G = { protein: 4, fat: 9, carbs: 4 } as const;

/** Macros for a kcal goal: protein and fat per kg, the rest from carbs. */
export const suggestMacros = (
  kcal: number,
  weightKg: number,
): Omit<INutritionGoalInput, 'kcal'> => {
  const protein = Math.round(PROTEIN_G_PER_KG * weightKg);
  const fat = Math.round(FAT_G_PER_KG * weightKg);
  const rest = kcal - protein * KCAL_PER_G.protein - fat * KCAL_PER_G.fat;

  return {
    protein,
    fat,
    carbs: Math.max(0, Math.round(rest / KCAL_PER_G.carbs)),
  };
};

/** Form text -> positive number or null. */
export const parseGoalValue = (text: string): number | null => {
  const value = Number(text.replace(',', '.'));

  return Number.isFinite(value) && value > 0 ? Math.round(value) : null;
};
