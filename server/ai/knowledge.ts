/**
 * Exercise library search: SQLite FTS5 (`exercises_fts`, bm25 ranking, prefix
 * match, diacritics-insensitive). All terms first, then any term, then a LIKE
 * substring fallback (e.g. "up" inside "pullup"). Typos / shorthand are
 * caught by a trigram similarity over names + aliases ("straigth bar dip").
 */
import type { Executor } from '../sql.ts';

import {
  fuzzyNameScore,
  nameSimilarity,
  normalizeExerciseName,
} from '../../shared/exerciseNames.ts';
import { queryAll } from '../sql.ts';

interface Row {
  id: string;
  name: string;
  aliases: string;
  modality: string;
  category: string;
  difficulty: string | null;
  measurement: string;
  description: string;
  variants: string;
  muscles: string;
  prev_name: string | null;
  next_name: string | null;
}

const DESCRIPTION_LIMIT = 280;
const MAX_TERMS = 6;

const visibility = (alias: string, userId?: string) => ({
  sql: userId
    ? `(${alias}.user_id IS NULL OR ${alias}.user_id = ?)`
    : `${alias}.user_id IS NULL`,
  params: userId ? [userId] : [],
});
/** Rows fetched before the exact-name boost */
const POOL_FACTOR = 3;
/** bm25 weights: id (unindexed), name, aliases, family, muscles, category, equipment, description */
const BM25 = 'bm25(exercises_fts, 0, 10, 6, 4, 2, 2, 1, 1)';

const SELECT = `SELECT x.id, x.name, x.aliases, x.modality, x.category, x.difficulty, x.measurement, x.description,
       x.variants, x.muscles, p.name AS prev_name, n.name AS next_name
  FROM exercises x
  LEFT JOIN exercises p ON p.id = x.prev_exercise_id
  LEFT JOIN exercises n ON n.id = x.next_exercise_id`;

/** Words of the query (letters / digits only, so FTS syntax cannot be injected). */
export const searchTerms = (query: string): string[] =>
  (
    query
      .normalize('NFKC')
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu) ?? []
  )
    .filter((t) => t.length > 1)
    .slice(0, MAX_TERMS);

const ftsRows = async (
  client: Executor,
  match: string,
  difficulty: string | undefined,
  limit: number,
  userId?: string,
): Promise<Row[]> => {
  const vis = visibility('x', userId);

  return await queryAll<Row>(
    client,
    `${SELECT}
       JOIN (SELECT id, ${BM25} AS rank FROM exercises_fts WHERE exercises_fts MATCH ?) f
         ON f.id = x.id
       WHERE x.archived = 0 AND x.deleted_at IS NULL AND ${vis.sql}
         ${difficulty ? 'AND x.difficulty = ?' : ''}
       ORDER BY f.rank LIMIT ?`,
    [match, ...vis.params, ...(difficulty ? [difficulty] : []), limit],
  );
};

const likeRows = async (
  client: Executor,
  terms: string[],
  difficulty: string | undefined,
  limit: number,
  userId?: string,
): Promise<Row[]> => {
  const haystack =
    "lower(x.name || ' ' || replace(replace(x.name, '-', ''), ' ', '') || ' ' || x.aliases || ' ' || COALESCE(x.family, '') || ' ' || x.muscles || ' ' || x.category)";
  const vis = visibility('x', userId);

  return await queryAll<Row>(
    client,
    `${SELECT}
       WHERE x.archived = 0 AND x.deleted_at IS NULL AND ${vis.sql}
         AND ${terms.map(() => `${haystack} LIKE ?`).join(' AND ')}
         ${difficulty ? 'AND x.difficulty = ?' : ''}
       ORDER BY length(x.name) LIMIT ?`,
    [
      ...vis.params,
      ...terms.map((t) => `%${t}%`),
      ...(difficulty ? [difficulty] : []),
      limit,
    ],
  );
};

const compact = (text: string) => searchTerms(text).join('');

const aliasList = (r: Pick<Row, 'aliases'>): string[] => {
  try {
    return JSON.parse(r.aliases) as string[];
  } catch {
    return [];
  }
};

/** Exact name / alias first, then names starting with the query, then bm25 order. */
const nameBoost = (rows: Row[], query: string, limit: number): Row[] => {
  const q = compact(query);
  const score = (r: Row) => {
    const name = compact(r.name);
    if (name === q || aliasList(r).some((a) => compact(a) === q)) {
      return 2;
    }

    return name.startsWith(q) ? 1 : 0;
  };

  return rows
    .map((r, i) => ({ r, i, s: score(r) }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .slice(0, limit)
    .map((x) => x.r);
};

/** Fuzzy (trigram) hits at or above this score are trusted. */
const FUZZY_MIN = 0.5;
/** A fuzzy hit this close beats the FTS ranking (typo in a name). */
const FUZZY_STRONG = 0.8;

/** Rows ordered by typo-tolerant similarity of the name or an alias to the query. */
const fuzzyRows = async (
  client: Executor,
  query: string,
  difficulty: string | undefined,
  limit: number,
  userId?: string,
): Promise<{ row: Row; score: number }[]> => {
  const vis = visibility('exercises', userId);
  const candidates = await queryAll<Pick<Row, 'id' | 'name' | 'aliases'>>(
    client,
    `SELECT id, name, aliases FROM exercises WHERE archived = 0 AND deleted_at IS NULL AND ${vis.sql}
         ${difficulty ? 'AND difficulty = ?' : ''}`,
    [...vis.params, ...(difficulty ? [difficulty] : [])],
  );
  const scored = candidates
    .map((r) => ({
      id: r.id,
      score: Math.max(
        fuzzyNameScore(r.name, query),
        ...aliasList(r).map((a) => fuzzyNameScore(a, query)),
      ),
    }))
    .filter((x) => x.score >= FUZZY_MIN)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
  if (scored.length === 0) {
    return [];
  }
  const rows = await queryAll<Row>(
    client,
    `${SELECT} WHERE x.id IN (${scored.map(() => '?').join(',')})`,
    scored.map((x) => x.id),
  );
  const byId = new Map(rows.map((r) => [r.id, r]));

  return scored.flatMap((x) => {
    const row = byId.get(x.id);

    return row ? [{ row, score: x.score }] : [];
  });
};

const uniqueRows = (rows: Row[]): Row[] => {
  const seen = new Set<string>();

  return rows.filter((r) => !seen.has(r.id) && !!seen.add(r.id));
};

/**
 * Ranked library rows for a free-text query: FTS5 (all terms, then any
 * term, then LIKE) merged with trigram matches, so typos still find the
 * exercise; a near-exact fuzzy match of a name / alias goes first.
 */
export const searchExerciseRows = async (
  client: Executor,
  query: string,
  difficulty?: string,
  limit = 8,
  userId?: string,
): Promise<Row[]> => {
  const terms = searchTerms(query);
  if (terms.length === 0) {
    return [];
  }
  const pool = limit * POOL_FACTOR;
  const quoted = terms.map((t) => `"${t}"*`);
  const fuzzy = await fuzzyRows(client, query, difficulty, pool, userId);
  const strong = fuzzy.filter((f) => f.score >= FUZZY_STRONG).map((f) => f.row);
  // "pull-over" / "push up" written apart: also the joined word ("pullover")
  const joined =
    terms.length > 1
      ? await ftsRows(client, `"${terms.join('')}"*`, difficulty, pool, userId)
      : [];
  const all = await ftsRows(client, quoted.join(' '), difficulty, pool, userId);
  if (all.length > 0 || joined.length > 0) {
    return nameBoost(uniqueRows([...strong, ...joined, ...all]), query, limit);
  }
  const any =
    terms.length > 1
      ? await ftsRows(client, quoted.join(' OR '), difficulty, pool, userId)
      : [];
  const fallback =
    any.length > 0
      ? any
      : await likeRows(client, terms, difficulty, pool, userId);

  return nameBoost(
    uniqueRows([...fuzzy.map((f) => f.row), ...fallback]),
    query,
    limit,
  );
};

/** Compact rows for the AI tool. */
export const searchExercises = async (
  client: Executor,
  query: string,
  difficulty?: string,
  limit = 8,
  userId?: string,
) =>
  (await searchExerciseRows(client, query, difficulty, limit, userId)).map(
    (r) => ({
      name: r.name,
      aliases: aliasList(r),
      category: r.category,
      difficulty: r.difficulty,
      measurement: r.measurement,
      muscles: JSON.parse(r.muscles) as string[],
      variants: JSON.parse(r.variants) as string[],
      easier: r.prev_name,
      harder: r.next_name,
      description:
        r.description.length > DESCRIPTION_LIMIT
          ? `${r.description.slice(0, DESCRIPTION_LIMIT)}...`
          : r.description,
    }),
  );

export interface ResolvedExercise {
  id: string;
  /** Canonical (English) library name — always shown instead of the input. */
  name: string;
  match: 'name' | 'alias' | 'search';
  /** Similarity of the input to the matched name / alias (0..1). */
  score: number;
}

/**
 * Library exercise for a free-text name: exact name, then alias (both
 * normalized: case, punctuation, spacing, plural), then the best FTS hit
 * whose name or alias overlaps the input by at least `minSimilarity`.
 */
export const resolveExerciseName = async (
  client: Executor,
  input: string,
  minSimilarity = 0,
  userId?: string,
): Promise<ResolvedExercise | null> => {
  const key = normalizeExerciseName(input);
  if (!key) {
    return null;
  }
  const vis = visibility('exercises', userId);
  const rows = await queryAll<Pick<Row, 'id' | 'name' | 'aliases'>>(
    client,
    `SELECT id, name, aliases FROM exercises WHERE archived = 0 AND deleted_at IS NULL AND ${vis.sql}`,
    [...vis.params],
  );
  const byName = rows.find((r) => normalizeExerciseName(r.name) === key);
  if (byName) {
    return { id: byName.id, name: byName.name, match: 'name', score: 1 };
  }
  const byAlias = rows.find((r) =>
    aliasList(r).some((a) => normalizeExerciseName(a) === key),
  );
  if (byAlias) {
    return { id: byAlias.id, name: byAlias.name, match: 'alias', score: 1 };
  }
  for (const hit of await searchExerciseRows(
    client,
    input,
    undefined,
    5,
    userId,
  )) {
    const score = Math.max(
      nameSimilarity(hit.name, input),
      fuzzyNameScore(hit.name, input),
      ...aliasList(hit).flatMap((a) => [
        nameSimilarity(a, input),
        fuzzyNameScore(a, input),
      ]),
    );
    if (score >= minSimilarity) {
      return { id: hit.id, name: hit.name, match: 'search', score };
    }
  }

  return null;
};
