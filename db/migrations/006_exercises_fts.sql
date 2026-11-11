-- Full-text search over the exercise library (AI tool `search_exercises`,
-- GET /api/exercises/search). Own-content FTS5 table keyed by the exercise id
-- (not rowid: rowids of a TEXT-keyed table may change on VACUUM), kept in sync by triggers.
CREATE VIRTUAL TABLE exercises_fts USING fts5 (
  id UNINDEXED,
  name,
  aliases,
  family,
  muscles,
  category,
  equipment,
  description,
  tokenize = 'unicode61 remove_diacritics 2'
);

INSERT INTO exercises_fts (id, name, aliases, family, muscles, category, equipment, description)
SELECT id, name, aliases, COALESCE(family, ''), muscles, category, equipment, description FROM exercises;

CREATE TRIGGER exercises_fts_insert AFTER INSERT ON exercises BEGIN
  INSERT INTO exercises_fts (id, name, aliases, family, muscles, category, equipment, description)
  VALUES (new.id, new.name, new.aliases, COALESCE(new.family, ''), new.muscles, new.category, new.equipment, new.description);
END;

CREATE TRIGGER exercises_fts_update AFTER UPDATE ON exercises BEGIN
  DELETE FROM exercises_fts WHERE id = old.id;
  INSERT INTO exercises_fts (id, name, aliases, family, muscles, category, equipment, description)
  VALUES (new.id, new.name, new.aliases, COALESCE(new.family, ''), new.muscles, new.category, new.equipment, new.description);
END;

CREATE TRIGGER exercises_fts_delete AFTER DELETE ON exercises BEGIN
  DELETE FROM exercises_fts WHERE id = old.id;
END;
