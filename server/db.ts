import type Database from 'better-sqlite3';

import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';

import { projectRoot } from './env.ts';

/**
 * The app talks to SQLite through the synchronous better-sqlite3 API.
 * Locally that is better-sqlite3 itself (always, even when `.env` holds the
 * cloud `DATABASE_URL`). With `DB_DRIVER=libsql` - or on Vercel (`VERCEL=1`)
 * unless `DB_DRIVER=sqlite` - the same API comes from `libsql` (better-sqlite3
 * compatible) and `DATABASE_URL` (+ `DATABASE_TOKEN`): `file:` URLs open a
 * plain local libSQL file, remote URLs (`libsql://`, `https://`, `http://`)
 * open an embedded replica - reads are served from a local copy, writes go to
 * the Turso primary. The URL and token are never logged.
 */
export type DB = Database.Database;

type DbConstructor = new (path: string, options?: object) => DB;

const nodeRequire = createRequire(import.meta.url);

const migrationsDir = (): string =>
  process.env.MIGRATIONS_DIR?.trim() ||
  resolve(projectRoot, 'db', 'migrations');

export const resolveDbPath = (): string => {
  const configured =
    process.env.SQLITE_PATH?.trim() || './data/preworkout.sqlite';

  return isAbsolute(configured) ? configured : resolve(projectRoot, configured);
};

/** Apply pending `db/migrations/*.sql` files in name order, each in a transaction. */
const migrate = (db: DB): string[] => {
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    name TEXT PRIMARY KEY,
    applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  )`);

  const applied = new Set(
    db
      .prepare('SELECT name FROM schema_migrations')
      .all()
      .map((row) => (row as { name: string }).name),
  );

  const dir = migrationsDir();
  const files = readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const newlyApplied: string[] = [];
  const record = db.prepare('INSERT INTO schema_migrations (name) VALUES (?)');

  for (const file of files) {
    if (applied.has(file)) {
      continue;
    }
    const sql = readFileSync(resolve(dir, file), 'utf-8');
    db.transaction(() => {
      db.exec(sql);
      record.run(file);
    })();
    newlyApplied.push(file);
  }

  return newlyApplied;
};

type RawStatement = Database.Statement<unknown[]>;

/**
 * Rewrite named parameters (`@name`, `:name`, `$name`) to `?` and return the
 * names in order. String literals, quoted identifiers and comments are skipped.
 */
const toPositional = (sql: string): { sql: string; names: string[] } => {
  const names: string[] = [];
  let out = '';
  let i = 0;
  while (i < sql.length) {
    const ch = sql[i];
    const next = sql[i + 1];
    if (ch === "'" || ch === '"' || ch === '`' || ch === '[') {
      const close = ch === '[' ? ']' : ch;
      let j = i + 1;
      while (j < sql.length) {
        if (sql[j] === close) {
          if (close !== ']' && sql[j + 1] === close) {
            j += 2;
            continue;
          }
          break;
        }
        j++;
      }
      out += sql.slice(i, j + 1);
      i = j + 1;
    } else if (ch === '-' && next === '-') {
      const j = sql.indexOf('\n', i);
      const end = j === -1 ? sql.length : j;
      out += sql.slice(i, end);
      i = end;
    } else if (ch === '/' && next === '*') {
      const j = sql.indexOf('*/', i + 2);
      const end = j === -1 ? sql.length : j + 2;
      out += sql.slice(i, end);
      i = end;
    } else if (
      (ch === '@' || ch === ':' || ch === '$') &&
      next !== undefined &&
      /[A-Za-z_]/.test(next)
    ) {
      let j = i + 1;
      while (j < sql.length && /\w/.test(sql[j])) {
        j++;
      }
      names.push(sql.slice(i + 1, j));
      out += '?';
      i = j;
    } else {
      out += ch;
      i++;
    }
  }

  return { sql: out, names };
};

const isNamedParams = (
  params: unknown[],
): params is [Record<string, unknown>] =>
  params.length === 1 &&
  typeof params[0] === 'object' &&
  params[0] !== null &&
  !Array.isArray(params[0]) &&
  !(params[0] instanceof Uint8Array);

/**
 * Make a libsql connection behave like better-sqlite3 for this app:
 * - a fresh native statement per execution: libsql 0.5 returns wrong rows when
 *   a prepared statement is re-run with new parameters (e.g. get('a') then
 *   get('b')), and the app reuses prepared statements in loops;
 * - strip the `_metadata` key libsql adds to `get()` rows (keeps JSON clean);
 * - embedded replica (`sync` given): after a write outside a transaction the
 *   next read first pulls from the primary, so a request reads its own writes
 *   (e.g. INSERT then SELECT the new row). Inside a transaction libsql already
 *   runs everything on the primary.
 */
const wrapLibsql = (db: DB, sync?: () => void): DB => {
  let dirty = false;
  const fresh = () => {
    if (sync && dirty && !db.inTransaction) {
      dirty = false;
      sync();
    }
  };
  const written = () => {
    if (sync) {
      dirty = true;
    }
  };

  const exec = db.exec.bind(db);
  db.exec = ((source: string) => {
    const result = exec(source);
    written();

    return result;
  }) as typeof db.exec;

  const prepare = db.prepare.bind(db);
  db.prepare = ((source: string) => {
    // libsql panics (crashing the process) on named parameters in writes sent
    // to the primary, so named parameters are rewritten to positional ones.
    const positional = toPositional(source);
    const bind = (params: unknown[]): unknown[] =>
      positional.names.length > 0 && isNamedParams(params)
        ? positional.names.map((name) => params[0][name] ?? null)
        : params;
    // Fail fast on SQL errors, like better-sqlite3.
    prepare(positional.sql);
    let pluck = false;
    let raw = false;
    const native = (): RawStatement => {
      const stmt = prepare(positional.sql);
      if (pluck) {
        stmt.pluck(true);
      }
      if (raw) {
        stmt.raw(true);
      }

      return stmt;
    };
    const facade = {
      source,
      run: (...params: unknown[]) => {
        const result = native().run(...bind(params));
        written();

        return result;
      },
      get: (...params: unknown[]) => {
        fresh();
        const row = native().get(...bind(params)) as
          | Record<string, unknown>
          | undefined;
        if (row === null || row === undefined) {
          return undefined;
        }
        if (typeof row === 'object' && '_metadata' in row) {
          delete row._metadata;
        }

        // libsql applies pluck mode to all() only.
        return pluck && !Array.isArray(row) ? Object.values(row)[0] : row;
      },
      all: (...params: unknown[]) => {
        fresh();

        return native().all(...bind(params));
      },
      iterate: (...params: unknown[]) => {
        fresh();

        return native().iterate(...bind(params));
      },
      pluck: (toggle = true) => {
        pluck = toggle;

        return facade;
      },
      raw: (toggle = true) => {
        raw = toggle;

        return facade;
      },
    };

    return facade as unknown as RawStatement;
  }) as typeof db.prepare;

  return db;
};

export interface IOpenedDatabase {
  db: DB;
  /** Local file, or the replica file for an embedded replica (never the URL). */
  path: string;
  applied: string[];
  /** Pull the newest writes from Turso (no-op without a remote). */
  sync: () => void;
}

const openLibsql = (url: string): IOpenedDatabase => {
  const Libsql = nodeRequire('libsql') as DbConstructor;

  if (url.startsWith('file:')) {
    const file = url.slice('file:'.length);
    const path = isAbsolute(file) ? file : resolve(projectRoot, file);
    mkdirSync(dirname(path), { recursive: true });
    const db = wrapLibsql(new Libsql(path));
    db.pragma('foreign_keys = ON');

    return { db, path, applied: migrate(db), sync: () => {} };
  }

  const replica =
    process.env.DATABASE_REPLICA_PATH?.trim() ||
    join(tmpdir(), 'preworkout-replica.db');
  mkdirSync(dirname(replica), { recursive: true });
  const raw = new Libsql(replica, {
    authToken: process.env.DATABASE_TOKEN?.trim() ?? '',
    syncUrl: url,
  });
  const sync = () => {
    (raw as unknown as { sync: () => unknown }).sync();
  };
  const db = wrapLibsql(raw, sync);
  sync();
  db.pragma('foreign_keys = ON');

  return {
    db,
    path: `${replica} (embedded replica of DATABASE_URL)`,
    applied: migrate(db),
    sync,
  };
};

/** `libsql` only on explicit `DB_DRIVER=libsql`, or on Vercel unless `DB_DRIVER=sqlite`. */
export const usesLibsql = (): boolean => {
  const driver = process.env.DB_DRIVER?.trim().toLowerCase();
  if (driver === 'libsql') {
    return true;
  }
  if (driver === 'sqlite') {
    return false;
  }

  return process.env.VERCEL === '1';
};

export const openDatabase = (): IOpenedDatabase => {
  if (usesLibsql()) {
    const url = process.env.DATABASE_URL?.trim();
    if (!url) {
      throw new Error('DB_DRIVER=libsql needs DATABASE_URL');
    }

    return openLibsql(url);
  }

  const path = resolveDbPath();
  mkdirSync(dirname(path), { recursive: true });

  const BetterSqlite = nodeRequire('better-sqlite3') as DbConstructor;
  const db = new BetterSqlite(path);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  const applied = migrate(db);

  return { db, path, applied, sync: () => {} };
};
