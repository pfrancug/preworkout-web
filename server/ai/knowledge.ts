/** Simple keyword search over the exercise library (FTS5 is a later step). */
import type { DB } from '../db.ts';

interface Row {
  name: string;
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

export const searchExercises = (
  db: DB,
  query: string,
  difficulty?: string,
  limit = 8,
) => {
  const terms = query
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length > 1)
    .slice(0, 5);
  if (terms.length === 0) {
    return [];
  }
  const haystack =
    "lower(x.name || ' ' || x.aliases || ' ' || COALESCE(x.family, '') || ' ' || x.muscles || ' ' || x.category)";
  const where = terms.map(() => `${haystack} LIKE ?`).join(' AND ');
  const rows = db
    .prepare(
      `SELECT x.name, x.category, x.difficulty, x.measurement, x.description,
              x.variants, x.muscles, p.name AS prev_name, n.name AS next_name
       FROM exercises x
       LEFT JOIN exercises p ON p.id = x.prev_exercise_id
       LEFT JOIN exercises n ON n.id = x.next_exercise_id
       WHERE x.archived = 0 AND ${where} ${difficulty ? 'AND x.difficulty = ?' : ''}
       ORDER BY length(x.name) LIMIT ?`,
    )
    .all(
      ...terms.map((t) => `%${t}%`),
      ...(difficulty ? [difficulty] : []),
      limit,
    ) as Row[];

  return rows.map((r) => ({
    name: r.name,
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
};
