-- Background AI jobs so a closed tab / sleeping iOS Safari does not lose
-- an in-flight chat reply, plan generation, or plan adjustment.
CREATE TABLE ai_jobs (
  id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('chat', 'create-plan', 'plan-adjust')),
  status TEXT NOT NULL CHECK (status IN ('pending', 'running', 'done', 'error')),
  lang TEXT,
  provider TEXT,
  model TEXT,
  -- Result / context: created plan id, or the plan being adjusted
  plan_id TEXT,
  proposal_id TEXT,
  -- chat: the assistant row this job is writing
  assistant_message_id INTEGER,
  error TEXT,
  result_json TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX ai_jobs_person_status ON ai_jobs (person_id, status, created_at);
