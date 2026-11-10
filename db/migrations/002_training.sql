-- Training: exercise library, training plans and workout logs.
-- Calisthenics first; `modality` + `measurement` leave room for gym (load-based) exercises later.

CREATE TABLE exercises (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  -- JSON array of alternative names (e.g. dataset abbreviations), used for search
  aliases TEXT NOT NULL DEFAULT '[]',
  modality TEXT NOT NULL DEFAULT 'calisthenics' CHECK (modality IN ('calisthenics', 'gym', 'cardio', 'mobility', 'other')),
  category TEXT NOT NULL,
  muscles TEXT NOT NULL DEFAULT '[]', -- JSON array
  equipment TEXT NOT NULL DEFAULT '[]', -- JSON array
  family TEXT,
  difficulty TEXT CHECK (difficulty IN ('beginner', 'intermediate', 'advanced', 'elite')),
  -- What one set records by default; added weight / assistance can be logged on any set
  measurement TEXT NOT NULL DEFAULT 'reps' CHECK (measurement IN ('reps', 'hold', 'reps_weight', 'distance_time')),
  description TEXT NOT NULL DEFAULT '',
  variants TEXT NOT NULL DEFAULT '[]', -- JSON array of progression variants (easier -> harder)
  prev_exercise_id TEXT REFERENCES exercises (id) ON DELETE SET NULL,
  next_exercise_id TEXT REFERENCES exercises (id) ON DELETE SET NULL,
  source TEXT NOT NULL DEFAULT 'custom', -- martjn | rafaeljaime | merged | custom
  source_license TEXT,
  source_url TEXT,
  links TEXT NOT NULL DEFAULT '[]', -- JSON array of { source, type, url, license }
  is_custom INTEGER NOT NULL DEFAULT 0 CHECK (is_custom IN (0, 1)),
  archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX exercises_category ON exercises (category);

CREATE TABLE training_plans (
  id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  goal TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  start_date TEXT, -- YYYY-MM-DD (cycle / mesocycle start)
  end_date TEXT,
  weeks INTEGER CHECK (weeks IS NULL OR weeks > 0),
  is_active INTEGER NOT NULL DEFAULT 0 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE UNIQUE INDEX training_plans_one_active ON training_plans (person_id) WHERE is_active = 1;

CREATE TABLE plan_days (
  id TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL REFERENCES training_plans (id) ON DELETE CASCADE,
  week INTEGER, -- NULL = repeats every week
  sort_index INTEGER NOT NULL,
  name TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT ''
);

CREATE INDEX plan_days_plan ON plan_days (plan_id, sort_index);

CREATE TABLE plan_exercises (
  id TEXT PRIMARY KEY,
  day_id TEXT NOT NULL REFERENCES plan_days (id) ON DELETE CASCADE,
  exercise_id TEXT NOT NULL REFERENCES exercises (id),
  sort_index INTEGER NOT NULL,
  variant TEXT,
  target_sets INTEGER,
  target_reps_min INTEGER,
  target_reps_max INTEGER,
  target_hold_min REAL, -- seconds
  target_hold_max REAL,
  target_weight_kg REAL,
  target_rpe REAL,
  rest_seconds INTEGER,
  progression_target TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT ''
);

CREATE INDEX plan_exercises_day ON plan_exercises (day_id, sort_index);

CREATE TABLE workout_sessions (
  id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  date TEXT NOT NULL, -- YYYY-MM-DD
  title TEXT NOT NULL DEFAULT '',
  category_id TEXT, -- activity category id (calendar categories)
  calendar_entry_id TEXT, -- optional link to calendar_entries.id of the same person
  plan_day_id TEXT REFERENCES plan_days (id) ON DELETE SET NULL,
  duration_min INTEGER,
  rpe REAL,
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX workout_sessions_person_date ON workout_sessions (person_id, date);

CREATE TABLE workout_exercises (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES workout_sessions (id) ON DELETE CASCADE,
  exercise_id TEXT NOT NULL REFERENCES exercises (id),
  plan_exercise_id TEXT REFERENCES plan_exercises (id) ON DELETE SET NULL,
  sort_index INTEGER NOT NULL,
  variant TEXT, -- progression variant actually performed
  notes TEXT NOT NULL DEFAULT ''
);

CREATE INDEX workout_exercises_session ON workout_exercises (session_id, sort_index);

CREATE TABLE workout_sets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  workout_exercise_id TEXT NOT NULL REFERENCES workout_exercises (id) ON DELETE CASCADE,
  sort_index INTEGER NOT NULL,
  is_warmup INTEGER NOT NULL DEFAULT 0 CHECK (is_warmup IN (0, 1)),
  reps INTEGER,
  hold_seconds REAL,
  weight_kg REAL, -- added load (weighted calisthenics now, gym loads later)
  distance_m REAL,
  duration_seconds INTEGER,
  assistance TEXT NOT NULL DEFAULT 'none' CHECK (assistance IN ('none', 'band', 'partner', 'other')),
  assistance_note TEXT NOT NULL DEFAULT '',
  rpe REAL,
  rir INTEGER,
  rest_seconds INTEGER,
  notes TEXT NOT NULL DEFAULT ''
);

CREATE INDEX workout_sets_exercise ON workout_sets (workout_exercise_id, sort_index);
