-- Real user accounts (Sign in with Apple) instead of one shared password.
--   users            one row per account; `owner-user` owns all data from
--                    before accounts (linked to an Apple ID later, from the
--                    app, while the temporary APP_PASSWORD login still works)
--   sessions         opaque session tokens (stored hashed): web cookie or
--                    iOS bearer token
--   people.user_id   sub-profiles belong to one account; every person-scoped
--                    table is reached through people, so it is scoped too
--   user_preferences app / UI preferences per account (was app_preferences,
--                    kept unchanged as a backup)
--   exercises.user_id NULL = shared library (datasets), else that account's
--                    custom exercise

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  apple_sub TEXT UNIQUE,
  email TEXT,
  email_verified INTEGER NOT NULL DEFAULT 0 CHECK (email_verified IN (0, 1)),
  name TEXT NOT NULL DEFAULT '',
  is_admin INTEGER NOT NULL DEFAULT 0 CHECK (is_admin IN (0, 1)),
  -- encrypted Apple refresh token + the client id that issued it (revoke on account deletion)
  apple_refresh_token TEXT,
  apple_client_id TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

INSERT INTO users (id, name, is_admin)
VALUES ('owner-user', COALESCE((SELECT name FROM people WHERE id = 'owner'), ''), 1);

CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK (kind IN ('cookie', 'bearer')),
  method TEXT NOT NULL DEFAULT 'apple' CHECK (method IN ('apple', 'password')),
  expires_at TEXT NOT NULL,
  last_used_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX sessions_user ON sessions (user_id);

ALTER TABLE people ADD COLUMN user_id TEXT REFERENCES users (id) ON DELETE CASCADE;
UPDATE people SET user_id = 'owner-user';
DROP INDEX people_single_owner;
CREATE UNIQUE INDEX people_user_owner ON people (user_id) WHERE is_owner = 1;
CREATE INDEX people_user ON people (user_id);

CREATE TABLE user_preferences (
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  value TEXT NOT NULL,
  PRIMARY KEY (user_id, key)
);

INSERT INTO user_preferences (user_id, key, value)
SELECT 'owner-user', key, value FROM app_preferences;

ALTER TABLE exercises ADD COLUMN user_id TEXT REFERENCES users (id) ON DELETE CASCADE;
UPDATE exercises SET user_id = 'owner-user' WHERE is_custom = 1;
CREATE INDEX exercises_user ON exercises (user_id);
