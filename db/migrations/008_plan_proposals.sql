-- AI proposals of training plan changes. The model never writes the plan:
-- the owner accepts (all or selected changes) or rejects a proposal; accepting
-- saves the new plan version and keeps the previous one as a snapshot here.
CREATE TABLE plan_proposals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  person_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  plan_id TEXT NOT NULL REFERENCES training_plans (id) ON DELETE CASCADE,
  -- training_plans.updated_at the proposal was computed from (stale check)
  plan_updated_at TEXT NOT NULL,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  lang TEXT NOT NULL DEFAULT 'en',
  instructions TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL DEFAULT '',
  changes TEXT NOT NULL DEFAULT '[]', -- JSON: resolved changes (ids, before / after)
  dropped TEXT NOT NULL DEFAULT '[]', -- JSON: model suggestions that could not be applied
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected')),
  accepted TEXT, -- JSON array of accepted change indexes
  plan_before TEXT, -- JSON snapshot of the plan before accepting
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  decided_at TEXT
);

CREATE INDEX plan_proposals_plan ON plan_proposals (plan_id, created_at);
