/**
 * Exercise references in AI markdown: the model writes [[Exercise Name]]
 * (names exactly as in the library), the UI resolves them against the
 * exercise library and renders a chip with details; unresolved = plain text.
 */

/** `[[Name]]`, name without brackets / new lines. */
export const EXERCISE_REF_RE = /\[\[([^[\]\n]{1,120})\]\]/g;

/** Link target used inside the markdown (kept by the sanitizer). */
export const EXERCISE_HREF_PREFIX = '#exercise=';

/** Words of a name: lower case, no accents / punctuation, singular ("Pull-ups" -> pull, up). */
const nameWords = (name: string): string[] =>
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

/** Case / punctuation / spacing / plural-insensitive key: "Pull-ups" = "pullup" = "Pull Up". */
export const normalizeExerciseName = (name: string): string =>
  nameWords(name).join('');

/** Names marked in a text (unique, in order). */
export const exerciseRefNames = (text: string): string[] => [
  ...new Set([...text.matchAll(EXERCISE_REF_RE)].map((m) => m[1].trim())),
];

/** Word overlap of two normalized names (0..1), for FTS fallback matches. */
export const nameSimilarity = (a: string, b: string): number => {
  const wa = new Set(nameWords(a));
  const wb = new Set(nameWords(b));
  const common = [...wa].filter((w) => wb.has(w)).length;

  return common / Math.max(wa.size, wb.size, 1);
};

/**
 * Replace [[Name]] with a markdown link to the resolved exercise id (shown
 * with the library name) or with the plain name when it is not in the library.
 */
export const linkExerciseRefs = (
  text: string,
  resolve: (name: string) => { id: string; name: string } | undefined,
): string =>
  text.replace(EXERCISE_REF_RE, (_, raw: string) => {
    const name = raw.trim();
    const exercise = resolve(name);

    return exercise
      ? `[${exercise.name.replace(/[[\]]/g, '')}](${EXERCISE_HREF_PREFIX}${encodeURIComponent(exercise.id)})`
      : name;
  });
