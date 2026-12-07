import type Database from 'better-sqlite3';

import { type Client, createClient } from '@libsql/client';
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, isAbsolute, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { projectRoot } from './env.ts';
import {
  isConnectionError,
  isSqliteBusy,
  retryIfTransientSync,
} from './sqliteErrors.ts';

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

export const migrationChecksum = (bytes: Buffer): string =>
  createHash('sha256').update(bytes).digest('hex');

const hasChecksumColumn = (db: DB): boolean =>
  (
    db.prepare('PRAGMA table_info(schema_migrations)').all() as {
      name: string;
    }[]
  ).some((row) => row.name === 'checksum');

/**
 * Apply pending `db/migrations/*.sql` files in name order, each in a transaction.
 * Every applied migration records the sha256 of its file in the nullable
 * `checksum` column (added by migration 028; rows applied before that stay
 * NULL until the backfill below fills them from the repo files). The column
 * may not exist yet on databases that predate 028, so recording checks for it
 * per migration — 028 itself adds the column during its own transaction.
 */
export const migrate = (db: DB): string[] => {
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

  const recordMigration = (file: string, checksum: string): void => {
    if (hasChecksumColumn(db)) {
      db.prepare(
        'INSERT INTO schema_migrations (name, checksum) VALUES (?, ?)',
      ).run(file, checksum);
    } else {
      db.prepare('INSERT INTO schema_migrations (name) VALUES (?)').run(file);
    }
  };

  const newlyApplied: string[] = [];

  for (const file of files) {
    if (applied.has(file)) {
      continue;
    }
    const bytes = readFileSync(resolve(dir, file));
    const checksum = migrationChecksum(bytes);
    db.transaction(() => {
      db.exec(bytes.toString('utf-8'));
      recordMigration(file, checksum);
    })();
    newlyApplied.push(file);
  }

  // Backfill NULL checksums (migrations applied before checksum recording
  // existed) from the repo files; idempotent and a no-op in backup snapshots
  // (empty migrations dir). Rows without a repo file keep NULL.
  if (hasChecksumColumn(db)) {
    const missing = db
      .prepare(
        'SELECT name FROM schema_migrations WHERE checksum IS NULL ORDER BY name',
      )
      .all() as { name: string }[];
    const backfill = db.prepare(
      'UPDATE schema_migrations SET checksum = ? WHERE name = ? AND checksum IS NULL',
    );
    for (const row of missing) {
      if (files.includes(row.name)) {
        backfill.run(
          migrationChecksum(readFileSync(resolve(dir, row.name))),
          row.name,
        );
      }
    }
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

/**
 * Recycle a reused Turso HTTP client after this idle time. A warm Vercel
 * function otherwise keeps a keep-alive socket that Turso may already have
 * closed, which surfaces as Hrana "stream not found" / connection closed.
 * Turso often drops the stream well before 45 s, so default to 10 s.
 */
const idleReconnectMs = (): number => {
  const raw = process.env.DATABASE_IDLE_RECONNECT_MS?.trim();
  if (raw === undefined || raw === '') {
    return 10_000;
  }
  const n = Number(raw);

  return Number.isFinite(n) && n >= 0 ? n : 10_000;
};

const createSync = (
  getRaw: () => {
    sync: () => unknown;
  },
): { syncNow: () => void; syncIfStale: () => void } => {
  let last = 0;
  const syncNow = () => {
    getRaw().sync();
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

type Connection = { raw: DB };

/**
 * Make a libsql connection behave like better-sqlite3 for this app:
 * - a fresh native statement per execution: libsql 0.5 returns wrong rows when
 *   a prepared statement is re-run with new parameters (e.g. get('a') then
 *   get('b')), and the app reuses prepared statements in loops;
 * - strip the `_metadata` key libsql adds to `get()` rows (keeps JSON clean);
 * - embedded replica (`sync` given): after a write outside a transaction the
 *   next read first pulls from the primary, so a request reads its own writes
 *   (e.g. INSERT then SELECT the new row). Inside a transaction libsql already
 *   runs everything on the primary;
 * - retry transient Turso errors (dropped Hrana/HTTP connections, SQLITE_BUSY)
 *   with a short backoff. Reads and `prepare` always retry; writes retry a
 *   lock, and retry a connection error only when it failed before the
 *   statement ran (safe). A remaining failure is mapped to 503 by the app.
 * - on a connection error, replace the underlying client so the retry does
 *   not reuse a dead keep-alive socket. The returned object stays stable
 *   across reconnects (Vercel reuses one client per warm function).
 */
const wrapLibsql = (
  conn: Connection,
  options?: {
    sync?: () => void;
    reconnect?: () => void;
  },
): DB => {
  const sync = options?.sync;
  const reconnect = options?.reconnect;
  let dirty = false;
  let lastUsed = Date.now();

  const touch = () => {
    lastUsed = Date.now();
  };

  const recycleIfIdle = () => {
    const limit = idleReconnectMs();
    if (!reconnect || limit === 0) {
      return;
    }
    if (Date.now() - lastUsed < limit) {
      return;
    }
    if (conn.raw.inTransaction) {
      return;
    }
    reconnect();
    touch();
  };

  const onConnectionRetry = (error: unknown) => {
    if (!reconnect || !isConnectionError(error) || conn.raw.inTransaction) {
      return;
    }
    console.warn('libsql: reconnecting after a transient connection error');
    reconnect();
    touch();
  };

  const fresh = () => {
    if (sync && dirty && !conn.raw.inTransaction) {
      dirty = false;
      retryIfTransientSync(() => sync(), { onRetry: onConnectionRetry });
    }
  };
  const written = () => {
    if (sync) {
      dirty = true;
    }
  };

  const exec = (source: string) => {
    recycleIfIdle();
    const result = retryIfTransientSync(() => conn.raw.exec(source), {
      shouldRetry: (error) => isSqliteBusy(error),
    });
    written();
    touch();

    return result;
  };

  const prepare = (source: string) => {
    // libsql panics (crashing the process) on named parameters in writes sent
    // to the primary, so named parameters are rewritten to positional ones.
    const positional = toPositional(source);
    const bind = (params: unknown[]): unknown[] =>
      positional.names.length > 0 && isNamedParams(params)
        ? positional.names.map((name) => params[0][name] ?? null)
        : params;
    let pluck = false;
    let rawMode = false;
    const native = (): RawStatement => {
      recycleIfIdle();
      const stmt = retryIfTransientSync(
        () => {
          const created = conn.raw.prepare(positional.sql) as RawStatement;
          if (pluck) {
            created.pluck(true);
          }
          if (rawMode) {
            created.raw(true);
          }

          return created;
        },
        { onRetry: onConnectionRetry },
      );
      touch();

      return stmt;
    };
    // Fail fast on SQL errors, like better-sqlite3.
    native();
    const facade = {
      source,
      run: (...params: unknown[]) => {
        // prepare is retried (including reconnect); run itself only retries a
        // busy lock, so a mid-flight write is not applied twice.
        const stmt = native();
        const result = retryIfTransientSync(() => stmt.run(...bind(params)), {
          shouldRetry: (error) => isSqliteBusy(error),
        });
        written();
        touch();

        return result;
      },
      get: (...params: unknown[]) => {
        fresh();
        const row = retryIfTransientSync(
          () =>
            native().get(...bind(params)) as
              | Record<string, unknown>
              | undefined,
          { onRetry: onConnectionRetry },
        );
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

        return retryIfTransientSync(() => native().all(...bind(params)), {
          onRetry: onConnectionRetry,
        });
      },
      iterate: (...params: unknown[]) => {
        fresh();

        return retryIfTransientSync(() => native().iterate(...bind(params)), {
          onRetry: onConnectionRetry,
        });
      },
      pluck: (toggle = true) => {
        pluck = toggle;

        return facade;
      },
      raw: (toggle = true) => {
        rawMode = toggle;

        return facade;
      },
    };

    return facade as unknown as RawStatement;
  };

  const close = () => {
    const raw = conn.raw as DB & { close?: () => void };
    raw.close?.();
  };

  const pragma = (...args: unknown[]) => {
    recycleIfIdle();
    const result = retryIfTransientSync(
      () => (conn.raw.pragma as (...pragmaArgs: unknown[]) => unknown)(...args),
      { onRetry: onConnectionRetry },
    );
    touch();

    return result;
  };

  const transaction = (fn: (...fnArgs: never[]) => unknown) =>
    conn.raw.transaction(fn);

  return new Proxy(conn.raw, {
    get(_target, prop) {
      switch (prop) {
        case 'prepare':
          return prepare;
        case 'exec':
          return exec;
        case 'pragma':
          return pragma;
        case 'transaction':
          return transaction;
        case 'close':
          return close;
        case 'inTransaction':
          return conn.raw.inTransaction;
        default: {
          const value = Reflect.get(conn.raw, prop, conn.raw);

          return typeof value === 'function'
            ? (value as (...fnArgs: unknown[]) => unknown).bind(conn.raw)
            : value;
        }
      }
    },
  }) as DB;
};

const closeQuietly = (db: DB): void => {
  try {
    const raw = db as DB & { close?: () => void };
    raw.close?.();
  } catch {
    // The previous client may already be dead.
  }
};

export interface IOpenedDatabase {
  db: DB;
  /**
   * Direct async libsql client (`@libsql/client`) over the same database,
   * for the modules migrated off the facade (server/repository.ts). The
   * facade `db` stays for the remaining callers during the migration.
   */
  client: Client;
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
    const openRaw = () => new Libsql(path);
    const conn: Connection = { raw: openRaw() };
    const db = wrapLibsql(conn, {
      reconnect: () => {
        closeQuietly(conn.raw);
        conn.raw = openRaw();
        conn.raw.pragma('foreign_keys = ON');
      },
    });
    db.pragma('foreign_keys = ON');

    return {
      db,
      client: createClient({ url: pathToFileURL(path).href }),
      path,
      applied: migrate(db),
      sync: () => {},
      syncNow: () => {},
    };
  }

  const authToken = process.env.DATABASE_TOKEN?.trim() ?? '';

  if (!wantsEmbeddedReplica()) {
    // Direct primary: reads and writes go to Turso over HTTP, no sync bytes.
    // The client is reused on a warm Vercel function; wrapLibsql reconnects
    // when a keep-alive socket is dropped or has sat idle too long.
    const openRaw = () => new Libsql(url, { authToken });
    const conn: Connection = { raw: openRaw() };
    const db = wrapLibsql(conn, {
      reconnect: () => {
        closeQuietly(conn.raw);
        conn.raw = openRaw();
        conn.raw.pragma('foreign_keys = ON');
      },
    });
    db.pragma('foreign_keys = ON');

    return {
      db,
      client: createClient({ url, authToken }),
      path: 'remote DATABASE_URL',
      applied: retryIfTransientSync(() => migrate(db)),
      sync: () => {},
      syncNow: () => {},
    };
  }

  const replica =
    process.env.DATABASE_REPLICA_PATH?.trim() ||
    resolve(projectRoot, 'data', 'preworkout-replica.db');
  mkdirSync(dirname(replica), { recursive: true });
  const openRaw = () =>
    new Libsql(replica, {
      authToken,
      syncUrl: url,
    });
  const conn: Connection = { raw: openRaw() };
  const { syncNow, syncIfStale } = createSync(
    () => conn.raw as unknown as { sync: () => unknown },
  );
  // After a local write, the next read must pull from the primary so the
  // request sees its own change. beforeRequest uses the throttled variant.
  const db = wrapLibsql(conn, {
    sync: syncNow,
    reconnect: () => {
      closeQuietly(conn.raw);
      conn.raw = openRaw();
      retryIfTransientSync(() =>
        (conn.raw as unknown as { sync: () => unknown }).sync(),
      );
      conn.raw.pragma('foreign_keys = ON');
    },
  });
  syncNow();
  db.pragma('foreign_keys = ON');

  return {
    db,
    // Transitional: in embedded-replica mode the async client talks to the
    // primary directly (not the local replica file), so migrated modules
    // read/write the primary while facade modules may lag until the next
    // sync. The default direct mode is unaffected.
    client: createClient({ url, authToken }),
    path: `${replica} (embedded replica of DATABASE_URL)`,
    applied: retryIfTransientSync(() => migrate(db)),
    sync: () => retryIfTransientSync(() => syncIfStale()),
    syncNow: () => retryIfTransientSync(() => syncNow()),
  };
};

export const openDatabase = (): IOpenedDatabase => {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    throw new Error(
      'DATABASE_URL is required (Turso). Set DATABASE_URL and DATABASE_TOKEN in .env.',
    );
  }

  return openLibsql(url);
};
