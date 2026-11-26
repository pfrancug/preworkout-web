import type Database from 'better-sqlite3';

import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, isAbsolute, resolve } from 'node:path';

import { projectRoot } from './env.ts';

/**
 * The app talks to SQLite through a better-sqlite3-compatible API provided by
 * `libsql`. Local dev and Vercel both use Turso (`DATABASE_URL` +
 * `DATABASE_TOKEN`). Remote URLs (`libsql://`, `https://`, `http://`) open a
 * direct connection to the Turso primary by default. That avoids Turso
 * "Embedded Syncs" (page-level replica traffic, billed in GB / month): on
 * Vercel the replica lived in /tmp, so every cold start downloaded the whole
 * database, and `scripts/backup-data.ts` did the same for each snapshot.
 * Set `DATABASE_EMBEDDED_REPLICA=1` to opt back into a local replica
 * (keep `DATABASE_REPLICA_PATH` on a persistent file). `file:` URLs open a
 * plain local libSQL file (scripts only). The URL and token are never logged.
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
 * libsql `sync()` talks to the Turso primary (Poland → regional RTT is often
 * 150–300 ms). Calling it on every HTTP request made the single-threaded API
 * feel laggy: a first-page burst of ~13 reads took ~3 s, and a 2.5 s job poll
 * blocked other clicks. Reads already come from the local replica, so a
 * request only needs a sync when the local copy may be stale — after a write
 * (handled in wrapLibsql) or when the last pull is older than this window.
 * Set DATABASE_SYNC_MIN_MS=0 to sync on every request.
 */
const syncMinIntervalMs = (): number => {
  const raw = process.env.DATABASE_SYNC_MIN_MS?.trim();
  if (raw === undefined || raw === '') {
    // Opt-in replicas only. 30 s is enough to see writes from another
    // instance without pulling pages on every request.
    return 30_000;
  }
  const n = Number(raw);

  return Number.isFinite(n) && n >= 0 ? n : 30_000;
};

/** Off by default: a serverless or one-shot replica is a full database download, counted as sync usage. */
const wantsEmbeddedReplica = (): boolean =>
  process.env.DATABASE_EMBEDDED_REPLICA?.trim() === '1';

const createSync = (raw: {
  sync: () => unknown;
}): { syncNow: () => void; syncIfStale: () => void } => {
  let last = 0;
  const syncNow = () => {
    raw.sync();
    last = Date.now();
  };
  const syncIfStale = () => {
    if (Date.now() - last < syncMinIntervalMs()) {
      return;
    }
    syncNow();
  };

  return { syncNow, syncIfStale };
};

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
  /** Pull newest Turso writes if the last pull is older than DATABASE_SYNC_MIN_MS (default 30 s, replica mode only). */
  sync: () => void;
  /** Pull newest Turso writes now (e.g. a session another instance just created). */
  syncNow: () => void;
}

const openLibsql = (url: string): IOpenedDatabase => {
  const Libsql = nodeRequire('libsql') as DbConstructor;

  if (url.startsWith('file:')) {
    const file = url.slice('file:'.length);
    const path = isAbsolute(file) ? file : resolve(projectRoot, file);
    mkdirSync(dirname(path), { recursive: true });
    const db = wrapLibsql(new Libsql(path));
    db.pragma('foreign_keys = ON');

    return {
      db,
      path,
      applied: migrate(db),
      sync: () => {},
      syncNow: () => {},
    };
  }

  const authToken = process.env.DATABASE_TOKEN?.trim() ?? '';

  if (!wantsEmbeddedReplica()) {
    // Direct primary: reads and writes go to Turso over HTTP, no sync bytes.
    const raw = new Libsql(url, { authToken });
    const db = wrapLibsql(raw);
    db.pragma('foreign_keys = ON');

    return {
      db,
      path: 'remote DATABASE_URL',
      applied: migrate(db),
      sync: () => {},
      syncNow: () => {},
    };
  }

  const replica =
    process.env.DATABASE_REPLICA_PATH?.trim() ||
    resolve(projectRoot, 'data', 'preworkout-replica.db');
  mkdirSync(dirname(replica), { recursive: true });
  const raw = new Libsql(replica, {
    authToken,
    syncUrl: url,
  });
  const { syncNow, syncIfStale } = createSync(
    raw as unknown as { sync: () => unknown },
  );
  // After a local write, the next read must pull from the primary so the
  // request sees its own change. beforeRequest uses the throttled variant.
  const db = wrapLibsql(raw, syncNow);
  syncNow();
  db.pragma('foreign_keys = ON');

  return {
    db,
    path: `${replica} (embedded replica of DATABASE_URL)`,
    applied: migrate(db),
    sync: syncIfStale,
    syncNow,
  };
};

/** Always Turso / libsql (local SQLite is no longer a runtime option). */
export const usesLibsql = (): boolean => true;

export const openDatabase = (): IOpenedDatabase => {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    throw new Error(
      'DATABASE_URL is required (Turso). Set DATABASE_URL and DATABASE_TOKEN in .env.',
    );
  }

  return openLibsql(url);
};
