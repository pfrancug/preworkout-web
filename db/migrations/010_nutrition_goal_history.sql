-- History of the daily nutrition goal: one row per person and start date
-- (saving twice on one day keeps the last value). A row with all values NULL
-- means the goal was removed from that date. Adherence uses the goal that was
-- in force on each day; days before the first goal use the first one.
CREATE TABLE nutrition_goal_history (
  person_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  valid_from TEXT NOT NULL, -- YYYY-MM-DD (local date of the change)
  kcal REAL CHECK (kcal IS NULL OR kcal > 0),
  protein REAL CHECK (protein IS NULL OR protein > 0),
  fat REAL CHECK (fat IS NULL OR fat > 0),
  carbs REAL CHECK (carbs IS NULL OR carbs > 0),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (person_id, valid_from)
);

INSERT INTO nutrition_goal_history (person_id, valid_from, kcal, protein, fat, carbs)
SELECT person_id, substr(updated_at, 1, 10), kcal, protein, fat, carbs FROM nutrition_goals;
