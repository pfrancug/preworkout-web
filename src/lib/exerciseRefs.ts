/**
 * Exercise references in AI markdown: the model writes [[Exercise Name]]
 * (names exactly as in the library), the UI resolves them against the
 * exercise library and renders a chip with details; unresolved = plain text.
 */

/** `[[Name]]`, name without brackets / new lines. */
export const EXERCISE_REF_RE = /\[\[([^[\]\n]{1,120})\]\]/g;

/** Link target used inside the markdown (kept by the sanitizer). */
export const EXERCISE_HREF_PREFIX = '#exercise=';

export { normalizeExerciseName } from '../../shared/exerciseNames';

/** Names marked in a text (unique, in order). */
export const exerciseRefNames = (text: string): string[] => [
  ...new Set([...text.matchAll(EXERCISE_REF_RE)].map((m) => m[1].trim())),
];

export { nameSimilarity } from '../../shared/exerciseNames';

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
