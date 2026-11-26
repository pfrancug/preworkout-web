/**
 * Sane bounds for every number a client may send (kept in sync with the iOS
 * app's `Limits`). Anything outside is rejected with 400.
 */
export const LIMITS = {
  bodyWeightKg: { min: 20, max: 500 },
  heightCm: { min: 50, max: 300 },
  ageYears: { min: 1, max: 120 },
  goalKcal: { max: 20_000 },
  goalMacroGrams: { max: 2_000 },
  reps: { max: 1_000 },
  attempts: { max: 1_000 },
  loadKg: { max: 1_000 },
  distanceM: { max: 500_000 },
  durationSeconds: { max: 86_400 },
  restSeconds: { max: 7_200 },
  plannedSets: { max: 100 },
  diaryKcal: { max: 20_000 },
  diaryMacroGrams: { max: 2_000 },
} as const;

/** Finite number inside [min, max]. */
export const inRange = (value: unknown, min: number, max: number): boolean =>
  typeof value === 'number' &&
  Number.isFinite(value) &&
  value >= min &&
  value <= max;

/** Parses a numeric profile text such as "80.5" or "80,5"; null when not a finite number. */
export const parseDecimalText = (raw: string): number | null => {
  const value = Number(raw.trim().replace(',', '.'));

  return raw.trim() !== '' && Number.isFinite(value) ? value : null;
};
