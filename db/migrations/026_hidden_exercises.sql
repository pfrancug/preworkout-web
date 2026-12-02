-- Per-account list of exercises the user does not want to see in the live
-- workout picker. Additive only: no existing table or row is touched.

CREATE TABLE user_hidden_exercises (
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  exercise_id TEXT NOT NULL REFERENCES exercises (id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (user_id, exercise_id)
);
