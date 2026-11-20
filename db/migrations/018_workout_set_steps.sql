-- Per-step reps/duration for combo (sequence) sets.
-- [] = a single-exercise set, or a legacy combo set that only stored one
-- value on workout_sets.reps / hold_seconds / duration_seconds.
-- When non-empty, those columns still store the LAST step's values so
-- older clients (iOS 0.1.1-0.1.3) keep working without schema knowledge.
ALTER TABLE workout_sets ADD COLUMN steps TEXT NOT NULL DEFAULT '[]';
