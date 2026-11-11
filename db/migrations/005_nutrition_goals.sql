-- Daily nutrition goal of a person: kcal + optional macros (g). Used for the
-- "% of days within ±10% of the goal" stat, the dashboard and AI reports.
CREATE TABLE nutrition_goals (
  person_id TEXT PRIMARY KEY REFERENCES people (id) ON DELETE CASCADE,
  kcal REAL CHECK (kcal IS NULL OR kcal > 0),
  protein REAL CHECK (protein IS NULL OR protein > 0),
  fat REAL CHECK (fat IS NULL OR fat > 0),
  carbs REAL CHECK (carbs IS NULL OR carbs > 0),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
