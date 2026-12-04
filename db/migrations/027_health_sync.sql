-- Apple Health data imported by the iOS app (two-way Health sync).
-- Everything is keyed by the HealthKit object UUID (or date + hour for steps),
-- so a re-sent batch after an interrupted sync is an idempotent upsert.
-- Samples the PreWorkout app wrote to Health itself are never imported.

-- Raw quantity samples: every body-weight reading and every nutrition entry.
CREATE TABLE health_samples (
  person_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  uuid TEXT NOT NULL,
  type TEXT NOT NULL
    CHECK (type IN ('weight', 'kcal', 'protein', 'fat', 'carbs')),
  date TEXT NOT NULL, -- YYYY-MM-DD, device-local day of start_at
  start_at TEXT NOT NULL, -- ISO timestamp
  end_at TEXT NOT NULL,
  value REAL NOT NULL, -- kg / kcal / g
  source_name TEXT NOT NULL DEFAULT '',
  source_bundle TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (person_id, uuid)
);

CREATE INDEX health_samples_person_type_date
  ON health_samples (person_id, type, date);

-- Step count per device-local hour (HealthKit statistics, de-duplicated
-- across iPhone and Apple Watch). Hours without steps have no row.
CREATE TABLE health_steps (
  person_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  date TEXT NOT NULL, -- YYYY-MM-DD
  hour INTEGER NOT NULL CHECK (hour BETWEEN 0 AND 23),
  steps INTEGER NOT NULL CHECK (steps >= 0),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (person_id, date, hour)
);

-- Workouts recorded by other apps (Apple Watch, Strava, ...), any activity.
CREATE TABLE health_workouts (
  person_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  uuid TEXT NOT NULL,
  date TEXT NOT NULL, -- YYYY-MM-DD, device-local day of start_at
  start_at TEXT NOT NULL,
  end_at TEXT NOT NULL,
  activity_type INTEGER NOT NULL, -- HKWorkoutActivityType raw value
  activity_name TEXT NOT NULL DEFAULT '', -- e.g. running, cycling
  duration_sec REAL NOT NULL,
  kcal REAL, -- active energy
  distance_m REAL,
  avg_hr REAL,
  max_hr REAL,
  min_hr REAL,
  elevation_m REAL,
  step_count REAL,
  swim_strokes REAL,
  indoor INTEGER CHECK (indoor IS NULL OR indoor IN (0, 1)),
  source_name TEXT NOT NULL DEFAULT '',
  source_bundle TEXT NOT NULL DEFAULT '',
  device TEXT NOT NULL DEFAULT '',
  metadata_json TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (person_id, uuid)
);

CREATE INDEX health_workouts_person_date ON health_workouts (person_id, date);
