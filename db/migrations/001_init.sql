-- Initial local schema (single owner + people managed by the owner).
-- Per-person data carries person_id; the owner is the fixed row id = 'owner'.

CREATE TABLE people (
  id TEXT PRIMARY KEY,
  is_owner INTEGER NOT NULL DEFAULT 0 CHECK (is_owner IN (0, 1)),
  name TEXT NOT NULL DEFAULT '',
  age TEXT NOT NULL DEFAULT '',
  height TEXT NOT NULL DEFAULT '',
  sex TEXT NOT NULL DEFAULT '' CHECK (sex IN ('', 'male', 'female')),
  avatar_url TEXT,
  -- 0 until activity categories were saved once (client seeds defaults)
  categories_initialized INTEGER NOT NULL DEFAULT 0 CHECK (categories_initialized IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE UNIQUE INDEX people_single_owner ON people (is_owner) WHERE is_owner = 1;

INSERT INTO people (id, is_owner) VALUES ('owner', 1);

-- App/UI preferences of the owner (sidebar, language, ...): key -> JSON value
CREATE TABLE app_preferences (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE diary_entries (
  person_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  id INTEGER NOT NULL,
  date TEXT NOT NULL, -- YYYY-MM-DD
  weight REAL,
  kcal REAL,
  protein REAL,
  fat REAL,
  carbs REAL,
  completed INTEGER NOT NULL DEFAULT 0 CHECK (completed IN (0, 1)),
  PRIMARY KEY (person_id, id)
);

CREATE INDEX diary_entries_person_date ON diary_entries (person_id, date);

CREATE TABLE activity_categories (
  person_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  icon TEXT NOT NULL,
  name TEXT NOT NULL,
  color TEXT NOT NULL,
  archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1)),
  sort_index INTEGER NOT NULL,
  PRIMARY KEY (person_id, id)
);

CREATE TABLE calendar_entries (
  person_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  date TEXT NOT NULL, -- YYYY-MM-DD
  type TEXT NOT NULL CHECK (type IN ('activity', 'custom')),
  activity_id TEXT,
  name TEXT,
  icon TEXT,
  color TEXT,
  time TEXT, -- HH:mm or NULL (all-day)
  time_end TEXT,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (person_id, id)
);

CREATE INDEX calendar_entries_person_date ON calendar_entries (person_id, date);

CREATE TABLE calendar_notes (
  person_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  date TEXT NOT NULL, -- YYYY-MM-DD
  note TEXT NOT NULL,
  PRIMARY KEY (person_id, date)
);

CREATE TABLE chat_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  person_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  parts TEXT NOT NULL, -- JSON array of { text }
  attached_dataset TEXT, -- JSON array of diary rows, or NULL
  sort_index INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX chat_messages_person_sort ON chat_messages (person_id, sort_index);
