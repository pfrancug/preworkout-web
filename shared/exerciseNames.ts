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

const trigrams = (key: string): Map<string, number> => {
  const padded = `  ${key} `;
  const grams = new Map<string, number>();
  for (let i = 0; i < padded.length - 2; i++) {
    const g = padded.slice(i, i + 3);
    grams.set(g, (grams.get(g) ?? 0) + 1);
  }

  return grams;
};

/**
 * Typo-tolerant similarity of two names (0..1): Dice coefficient of the
 * character trigrams of the normalized names ("tuck front lver" ~ "Tuck Front Lever").
 */
export const fuzzyNameScore = (a: string, b: string): number => {
  const ka = normalizeExerciseName(a);
  const kb = normalizeExerciseName(b);
  if (!ka || !kb) {
    return 0;
  }
  if (ka === kb) {
    return 1;
  }
  const ga = trigrams(ka);
  const gb = trigrams(kb);
  let common = 0;
  let total = 0;
  for (const [g, n] of ga) {
    common += Math.min(n, gb.get(g) ?? 0);
    total += n;
  }
  for (const n of gb.values()) {
    total += n;
  }

  return total ? (2 * common) / total : 0;
};
