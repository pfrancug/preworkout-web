-- Distinguish body weight entered in PreWorkout from a value imported
-- from Apple Health. health_weight holds the Health sample when it should
-- be shown beside the app value; source says where `weight` itself came from.

ALTER TABLE diary_entries ADD COLUMN source TEXT NOT NULL DEFAULT 'app'
  CHECK (source IN ('app', 'health'));

ALTER TABLE diary_entries ADD COLUMN health_weight REAL;
