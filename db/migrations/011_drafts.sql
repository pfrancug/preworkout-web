-- Unsaved editor drafts (plan editor, workout log), saved on every change so a
-- reload or crash loses nothing. One row per person + editor + entity
-- (`entity_key` = plan / workout id, or `new...` for an unsaved one).
-- The browser keeps a copy in localStorage too; the newer one wins on restore.
CREATE TABLE drafts (
  person_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('plan', 'workout')),
  entity_key TEXT NOT NULL,
  data TEXT NOT NULL, -- JSON: the editor state (ITrainingPlanInput / IWorkoutInput)
  updated_at TEXT NOT NULL, -- client time of the change (ISO), newer wins
  PRIMARY KEY (person_id, kind, entity_key)
);
