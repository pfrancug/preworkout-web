/**
 * Exercise library search: SQLite FTS5 (`exercises_fts`, bm25 ranking, prefix
 * match, diacritics-insensitive). All terms first, then any term, then a LIKE
 * substring fallback (e.g. "up" inside "pullup").
 */
import type { DB } from '../db.ts';

import {
  nameSimilarity,
  normalizeExerciseName,
} from '../../shared/exerciseNames.ts';

interface Row {
  id: string;
  name: string;
  aliases: string;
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
/** Rows fetched before the exact-name boost */
const POOL_FACTOR = 3;
/** bm25 weights: id (unindexed), name, aliases, family, muscles, category, equipment, description */
const BM25 = 'bm25(exercises_fts, 0, 10, 6, 4, 2, 2, 1, 1)';

const SELECT = `SELECT x.id, x.name, x.aliases, x.category, x.difficulty, x.measurement, x.description,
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

const ftsRows = (
  db: DB,
  match: string,
  difficulty: string | undefined,
  limit: number,
): Row[] =>
  db
    .prepare(
      `${SELECT}
       JOIN (SELECT id, ${BM25} AS rank FROM exercises_fts WHERE exercises_fts MATCH ?) f
         ON f.id = x.id
       WHERE x.archived = 0 ${difficulty ? 'AND x.difficulty = ?' : ''}
       ORDER BY f.rank LIMIT ?`,
    )
    .all(match, ...(difficulty ? [difficulty] : []), limit) as Row[];

const likeRows = (
  db: DB,
  terms: string[],
  difficulty: string | undefined,
  limit: number,
): Row[] => {
  const haystack =
    "lower(x.name || ' ' || replace(replace(x.name, '-', ''), ' ', '') || ' ' || x.aliases || ' ' || COALESCE(x.family, '') || ' ' || x.muscles || ' ' || x.category)";

  return db
    .prepare(
      `${SELECT}
       WHERE x.archived = 0 AND ${terms.map(() => `${haystack} LIKE ?`).join(' AND ')}
         ${difficulty ? 'AND x.difficulty = ?' : ''}
       ORDER BY length(x.name) LIMIT ?`,
    )
    .all(
      ...terms.map((t) => `%${t}%`),
      ...(difficulty ? [difficulty] : []),
      limit,
    ) as Row[];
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

/** Ranked library rows for a free-text query. */
export const searchExerciseRows = (
  db: DB,
  query: string,
  difficulty?: string,
  limit = 8,
): Row[] => {
  const terms = searchTerms(query);
  if (terms.length === 0) {
    return [];
  }
  const pool = limit * POOL_FACTOR;
  const quoted = terms.map((t) => `"${t}"*`);
  const all = ftsRows(db, quoted.join(' '), difficulty, pool);
  if (all.length > 0) {
    return nameBoost(all, query, limit);
  }
  const any =
    terms.length > 1 ? ftsRows(db, quoted.join(' OR '), difficulty, pool) : [];

  return nameBoost(
    any.length > 0 ? any : likeRows(db, terms, difficulty, pool),
    query,
    limit,
  );
};

/** Compact rows for the AI tool. */
export const searchExercises = (
  db: DB,
  query: string,
  difficulty?: string,
  limit = 8,
) =>
  searchExerciseRows(db, query, difficulty, limit).map((r) => ({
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
  }));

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
export const resolveExerciseName = (
  db: DB,
  input: string,
  minSimilarity = 0,
): ResolvedExercise | null => {
  const key = normalizeExerciseName(input);
  if (!key) {
    return null;
  }
  const rows = db
    .prepare('SELECT id, name, aliases FROM exercises WHERE archived = 0')
    .all() as Pick<Row, 'id' | 'name' | 'aliases'>[];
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
  for (const hit of searchExerciseRows(db, input, undefined, 5)) {
    const score = Math.max(
      nameSimilarity(hit.name, input),
      ...aliasList(hit).map((a) => nameSimilarity(a, input)),
    );
    if (score >= minSimilarity) {
      return { id: hit.id, name: hit.name, match: 'search', score };
    }
  }

  return null;
};
