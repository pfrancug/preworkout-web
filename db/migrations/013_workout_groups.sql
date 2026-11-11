-- Workout log structure for quick log / free-form sessions:
--   group_id  exercises with the same id are done together (superset / pair, "A + B")
--   sequence  JSON array of exercise ids done in order as ONE set (combo / flow,
--             "A -> B -> C"); '[]' = a single exercise. For a sequence,
--             exercise_id = its first exercise. Timed sessions use
--             workout_sets.duration_seconds (no schema change needed).
ALTER TABLE workout_exercises ADD COLUMN group_id TEXT;
ALTER TABLE workout_exercises ADD COLUMN sequence TEXT NOT NULL DEFAULT '[]';
