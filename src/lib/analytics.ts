import type { IExerciseBest } from '@lib/api';

import { MINUS } from '@constants/display';

/** Locale number, or null when missing. */
export const formatNumber = (
  value: number | null | undefined,
  lang: string,
  digits = 1,
): string | null =>
  value === null || value === undefined
    ? null
    : value.toLocaleString(lang, { maximumFractionDigits: digits });

/** "+0.4" / "−0.4" with a real minus sign. */
export const formatSigned = (
  value: number | null | undefined,
  lang: string,
  digits = 1,
): string | null => {
  const text = formatNumber(
    value === null || value === undefined ? value : Math.abs(value),
    lang,
    digits,
  );
  if (text === null || value === null || value === undefined) {
    return null;
  }

  return value > 0 ? `+${text}` : value < 0 ? `${MINUS}${text}` : text;
};

/** The headline metric of an exercise, by its measurement type. */
export const headlineBest = (
  best: IExerciseBest | null,
  measurement: string,
): number | null => {
  if (!best) {
    return null;
  }
  if (measurement === 'hold') {
    return best.maxHoldSeconds;
  }
  if (measurement === 'reps_weight') {
    return best.maxWeightKg ?? best.maxReps;
  }

  return best.maxReps;
};
