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

/** Retry a synchronous database write a few times when SQLite reports a busy lock. */
export const retryIfBusy = async <T>(
  fn: () => T,
  attempts = 4,
  baseDelayMs = 80,
): Promise<T> => {
  let last: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return fn();
    } catch (error) {
      last = error;
      if (!isSqliteBusy(error) || i === attempts - 1) {
        throw error;
      }
      await new Promise((resolve) => {
        setTimeout(resolve, baseDelayMs * 2 ** i);
      });
    }
  }
  throw last;
};
