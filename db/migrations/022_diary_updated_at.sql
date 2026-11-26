-- Per-row stamp so an ETag changes when a single diary entry is edited.
ALTER TABLE diary_entries ADD COLUMN updated_at TEXT NOT NULL DEFAULT '';

UPDATE diary_entries
   SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
 WHERE updated_at = '';
