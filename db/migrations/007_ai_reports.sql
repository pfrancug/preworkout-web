-- Saved AI reports per person (evaluation, training cycle summary,
-- weight / kcal / macro summary): the answer plus the code-computed facts it was based on.
CREATE TABLE ai_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  person_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('evaluate', 'cycle_summary', 'nutrition_summary')),
  date_from TEXT NOT NULL, -- YYYY-MM-DD
  date_to TEXT NOT NULL,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  lang TEXT NOT NULL DEFAULT 'en',
  focus TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL,
  facts TEXT NOT NULL DEFAULT '{}', -- JSON
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX ai_reports_person ON ai_reports (person_id, created_at);
