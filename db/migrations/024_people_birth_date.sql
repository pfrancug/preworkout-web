-- Birth date (ISO yyyy-mm-dd) replaces the free-text age. Age is computed
-- from it; the legacy `age` text stays as a fallback while it is NULL.

ALTER TABLE people ADD COLUMN birth_date TEXT;
