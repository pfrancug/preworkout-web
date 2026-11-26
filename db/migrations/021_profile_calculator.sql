-- Optional last name, activity factor and calculator weight on each profile.
-- Activity is the TDEE multiplier (1, 1.2, 1.375, 1.55, 1.725, 1.9) or NULL
-- when the user has not chosen a level yet. Weight is the calculator's
-- current value (text, like height); the diary stays the history of weigh-ins.

ALTER TABLE people ADD COLUMN last_name TEXT NOT NULL DEFAULT '';
ALTER TABLE people ADD COLUMN activity REAL;
ALTER TABLE people ADD COLUMN weight TEXT NOT NULL DEFAULT '';
