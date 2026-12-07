// Shared internal libsql helpers for the repository modules (retry
// plumbing, query/run helpers, write transactions).
import type { Client, Transaction } from '@libsql/client';

import { isSqliteBusy, isTransientDbError } from './sqliteErrors.ts';

/**
 * Direct async libsql client (`@libsql/client`):
 * every statement runs through `execute({ sql, args })` with positional `?`
 * binding, and the multi-statement writes below run in an explicit
 * `client.transaction('write')` transaction (see withWriteTx). SQL strings
 * and result shapes are unchanged from the facade version.
 */
export type Executor = Client | Transaction;

export type SqlValue = string | number | null;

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
  args: SqlValue[],
): Promise<T[]> => {
  const result = await withRetry(
    () => exec.execute({ sql, args }),
    isTransientDbError,
  );

  return result.rows as unknown as T[];
};

export const queryOne = async <T>(
  exec: Executor,
  sql: string,
  args: SqlValue[],
): Promise<T | undefined> => {
  const rows = await queryAll<T>(exec, sql, args);

  return rows[0];
};

/** Runs a write statement; returns the affected row count (facade `run().changes`). */
export const runSql = async (
  exec: Executor,
  sql: string,
  args: SqlValue[],
): Promise<number> => {
  const result = await withRetry(
    () => exec.execute({ sql, args }),
    isSqliteBusy,
  );

  return result.rowsAffected;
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

export const now = () => new Date().toISOString();
