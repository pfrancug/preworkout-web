/**
 * Direct async libsql helpers shared by the migrated server modules
 * (the same shape as the private helpers in `server/repository.ts`):
 * every statement runs through `execute({ sql, args })`, multi-statement
 * writes run in an explicit `client.transaction('write')` transaction,
 * and named parameters (`@name`, `:name`, `$name`) are rewritten to
 * positional `?` exactly like the removed better-sqlite3 facade did
 * (named parameters in writes sent to the primary are unsafe there).
 */
import type { Client, Transaction } from '@libsql/client';

import { isSqliteBusy, isTransientDbError } from './sqliteErrors.ts';

export type Executor = Client | Transaction;

export type SqlValue = string | number | bigint | Uint8Array | null;

export type SqlArgs =
  | readonly (SqlValue | undefined)[]
  | Record<string, SqlValue | undefined>;

export interface IRunResult {
  changes: number;
  lastInsertRowid: number | bigint;
}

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

const bindStatement = (
  sql: string,
  args: SqlArgs | undefined,
): { sql: string; args: SqlValue[] } => {
  const positional = toPositional(sql);
  if (args === undefined) {
    return { sql: positional.sql, args: [] };
  }
  if (Array.isArray(args)) {
    return { sql: positional.sql, args: args.map((value) => value ?? null) };
  }

  const named = args as Record<string, SqlValue | undefined>;

  return {
    sql: positional.sql,
    args: positional.names.map((name) => named[name] ?? null),
  };
};

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

/**
 * Retry like the old facade did: reads retry transient Turso errors, writes
 * retry only SQLITE_BUSY locks (a write that failed mid-flight must not be
 * applied twice). 4 attempts, 40 ms doubling backoff, as before.
 */
const withRetry = async <T>(
  fn: () => Promise<T>,
  shouldRetry: (error: unknown) => boolean,
): Promise<T> => {
  let last: unknown;
  for (let i = 0; i < 4; i++) {
    try {
      return await fn();
    } catch (error) {
      last = error;
      if (!shouldRetry(error) || i === 3) {
        throw error;
      }
      await sleep(40 * 2 ** i);
    }
  }

  throw last;
};

export const queryAll = async <T>(
  exec: Executor,
  sql: string,
  args?: SqlArgs,
): Promise<T[]> => {
  const result = await withRetry(
    () => exec.execute(bindStatement(sql, args)),
    isTransientDbError,
  );

  return result.rows as unknown as T[];
};

export const queryOne = async <T>(
  exec: Executor,
  sql: string,
  args?: SqlArgs,
): Promise<T | undefined> => {
  const rows = await queryAll<T>(exec, sql, args);

  return rows[0];
};

/** Runs a write statement; mirrors the facade `run()` result. */
export const runSql = async (
  exec: Executor,
  sql: string,
  args?: SqlArgs,
): Promise<IRunResult> => {
  const result = await withRetry(
    () => exec.execute(bindStatement(sql, args)),
    isSqliteBusy,
  );

  return {
    changes: result.rowsAffected,
    lastInsertRowid: result.lastInsertRowid ?? 0,
  };
};

/** Explicit write transaction: commit on success, rollback on any failure. */
export const withWriteTx = async <T>(
  client: Client,
  fn: (tx: Transaction) => Promise<T>,
): Promise<T> => {
  const tx = await client.transaction('write');
  try {
    const result = await fn(tx);
    await tx.commit();

    return result;
  } catch (error) {
    await tx.rollback().catch(() => undefined);
    throw error;
  } finally {
    tx.close();
  }
};
