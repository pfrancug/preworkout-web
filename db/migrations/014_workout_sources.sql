-- Immutable source record of an AI quick log: the pasted notes and the model's
-- parsed result, created when parsing finishes (kept even if the workout is
-- never saved), linked to the workout on its first save together with a
-- snapshot of what was saved. Never edited: the only allowed update links an
-- unlinked row once; rows are deleted only with their workout (or person).
CREATE TABLE workout_sources (
  id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  workout_id TEXT UNIQUE REFERENCES workout_sessions (id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'quick_log' CHECK (kind IN ('quick_log')),
  source_text TEXT NOT NULL,
  -- JSON: { modelOutput (as the model returned it), entries (written -> matched,
  -- matchedVia name / alias / guess / null), workout (parsed draft), warnings }
  ai_output_json TEXT NOT NULL,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  linked_at TEXT,
  -- JSON: the workout input as saved the first time (IWorkoutInput)
  final_snapshot_json TEXT
);

CREATE INDEX workout_sources_person ON workout_sources (person_id, created_at);

CREATE TRIGGER workout_sources_immutable
BEFORE UPDATE ON workout_sources
WHEN OLD.workout_id IS NOT NULL
  OR NEW.workout_id IS NULL
  OR NEW.final_snapshot_json IS NULL
  OR NEW.linked_at IS NULL
  OR NEW.id IS NOT OLD.id
  OR NEW.person_id IS NOT OLD.person_id
  OR NEW.kind IS NOT OLD.kind
  OR NEW.source_text IS NOT OLD.source_text
  OR NEW.ai_output_json IS NOT OLD.ai_output_json
  OR NEW.provider IS NOT OLD.provider
  OR NEW.model IS NOT OLD.model
  OR NEW.created_at IS NOT OLD.created_at
BEGIN
  SELECT RAISE(ABORT, 'workout_sources rows are immutable (only linking once is allowed)');
END;

CREATE TRIGGER workout_sources_no_delete
BEFORE DELETE ON workout_sources
WHEN EXISTS (SELECT 1 FROM people WHERE id = OLD.person_id)
  AND (OLD.workout_id IS NULL
    OR EXISTS (SELECT 1 FROM workout_sessions WHERE id = OLD.workout_id))
BEGIN
  SELECT RAISE(ABORT, 'workout_sources rows are deleted only with their workout');
END;
