/**
 * Exercise name matching shared by the UI and the local API: library names
 * and aliases compare case / accent / punctuation / spacing / plural-insensitive
 * ("Pull-ups" = "pullup" = "Pull Up").
 */

/** User alias limits. */
export const ALIAS_MAX_LENGTH = 80;
export const ALIASES_MAX = 30;

/** Words of a name: lower case, no accents / punctuation, singular ("Pull-ups" -> pull, up). */
export const nameWords = (name: string): string[] =>
  name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    .map((w) =>
      w.length >= 3 && w.endsWith('s') && !w.endsWith('ss')
        ? w.slice(0, -1)
        : w,
    );

/** Comparison key of a name or alias. */
export const normalizeExerciseName = (name: string): string =>
  nameWords(name).join('');

/** Word overlap of two names (0..1), for full-text fallback matches. */
export const nameSimilarity = (a: string, b: string): number => {
  const wa = new Set(nameWords(a));
  const wb = new Set(nameWords(b));
  const common = [...wa].filter((w) => wb.has(w)).length;

  return common / Math.max(wa.size, wb.size, 1);
};
