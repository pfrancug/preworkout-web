/** Turso / libSQL write-lock errors (one writer; a dropped Hrana stream can linger). */
export const isSqliteBusy = (error: unknown): boolean => {
  if (error == null) {
    return false;
  }
  const code =
    typeof error === 'object' && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';
  const message = error instanceof Error ? error.message : String(error);

  return (
    code === 'SQLITE_BUSY' ||
    /SQLITE_BUSY/i.test(code) ||
    /SQLITE_BUSY/i.test(message) ||
    /database is locked/i.test(message)
  );
};

const codeOf = (error: unknown): string =>
  typeof error === 'object' && error !== null && 'code' in error
    ? String((error as { code?: unknown }).code)
    : '';

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/** HTTP / socket failures that are safe to retry after a short wait (and often a reconnect). */
export const isConnectionError = (error: unknown): boolean => {
  if (error == null || isSqliteBusy(error)) {
    return false;
  }
  const code = codeOf(error);
  const message = messageOf(error);

  return (
    /ECONNRESET|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|EPIPE|EAI_AGAIN|UND_ERR_/i.test(
      code,
    ) ||
    /connection closed|ECONNRESET|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|EPIPE|fetch failed|IncompleteMessage|HttpDispatch|UND_ERR_|socket hang up|STREAM_CLOSED|stream (closed|reset|not found)|Hrana\(/i.test(
      message,
    )
  );
};

/** Transient Turso / libSQL errors: locks, dropped Hrana streams, and brief network blips. */
export const isTransientDbError = (error: unknown): boolean =>
  isSqliteBusy(error) || isConnectionError(error);

/** Driver errors whose raw text must never be returned to clients. */
export const isDbDriverError = (error: unknown): boolean => {
  if (isTransientDbError(error)) {
    return true;
  }
  const message = messageOf(error);

  return /Hrana\(|libsql|SQLITE_|Sync\(/i.test(message);
};

/** Generic message for 503 responses. Never include the driver text. */
export const TRANSIENT_DB_MESSAGE =
  'Service temporarily unavailable, try again shortly';

const sleepSync = (ms: number): void => {
  const buf = new Int32Array(new SharedArrayBuffer(4));
  Atomics.wait(buf, 0, 0, Math.max(0, ms));
};

export interface IRetryOptions {
  attempts?: number;
  baseDelayMs?: number;
  shouldRetry?: (error: unknown) => boolean;
  onRetry?: (error: unknown, attempt: number) => void;
}

/** Retry a synchronous database call with exponential backoff. */
export const retryIfTransientSync = <T>(
  fn: () => T,
  options: IRetryOptions = {},
): T => {
  const attempts = options.attempts ?? 4;
  const baseDelayMs = options.baseDelayMs ?? 40;
  const shouldRetry = options.shouldRetry ?? isTransientDbError;
  let last: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return fn();
    } catch (error) {
      last = error;
      if (!shouldRetry(error) || i === attempts - 1) {
        throw error;
      }
      options.onRetry?.(error, i);
      sleepSync(baseDelayMs * 2 ** i);
    }
  }
  throw last;
};

/** Retry a database write a few times when SQLite reports a busy lock. */
export const retryIfBusy = async <T>(
  fn: () => T,
  attempts = 4,
  baseDelayMs = 80,
): Promise<T> =>
  retryIfTransient(fn, { attempts, baseDelayMs, shouldRetry: isSqliteBusy });

/** Async retry with exponential backoff for route handlers. */
export const retryIfTransient = async <T>(
  fn: () => T,
  options: IRetryOptions = {},
): Promise<T> => {
  const attempts = options.attempts ?? 4;
  const baseDelayMs = options.baseDelayMs ?? 80;
  const shouldRetry = options.shouldRetry ?? isTransientDbError;
  let last: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return fn();
    } catch (error) {
      last = error;
      if (!shouldRetry(error) || i === attempts - 1) {
        throw error;
      }
      options.onRetry?.(error, i);
      await new Promise((resolve) => {
        setTimeout(resolve, baseDelayMs * 2 ** i);
      });
    }
  }
  throw last;
};
