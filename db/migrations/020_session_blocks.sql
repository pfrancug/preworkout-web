-- Session / block: a timed practice (e.g. 40 min of handstand) logged as
-- one entry with total duration and optional attempt count, not as sets.
-- Existing rows stay kind = sets. A conservative backfill marks the obvious
-- case (one duration-only set, no reps/hold/distance, not a combo).

ALTER TABLE workout_exercises
  ADD COLUMN kind TEXT NOT NULL DEFAULT 'sets'
  CHECK (kind IN ('sets', 'session'));

ALTER TABLE workout_sets
  ADD COLUMN attempts INTEGER NULL
  CHECK (attempts IS NULL OR attempts >= 0);

UPDATE workout_exercises
SET kind = 'session'
WHERE id IN (
  SELECT we.id
  FROM workout_exercises we
  JOIN workout_sets s ON s.workout_exercise_id = we.id
  WHERE (we.sequence = '[]' OR we.sequence = '' OR we.sequence IS NULL)
  GROUP BY we.id
  HAVING COUNT(*) = 1
     AND SUM(CASE WHEN s.reps IS NULL
                   AND s.hold_seconds IS NULL
                   AND s.distance_m IS NULL
                   AND s.duration_seconds IS NOT NULL
                  THEN 1 ELSE 0 END) = 1
);
