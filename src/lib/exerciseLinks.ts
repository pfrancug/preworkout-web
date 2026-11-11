/** YouTube search for an exercise's canonical name (when the library has no example links). */
export const exampleSearchUrl = (name: string): string =>
  `https://www.youtube.com/results?search_query=${encodeURIComponent(`${name} exercise`)}`;

/** Exercise page in the library (selects the exercise). */
export const exercisePagePath = (id: string): string =>
  `/exercises?id=${encodeURIComponent(id)}`;
