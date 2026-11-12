import { ApiError, request } from '@lib/api/http';
import { randomId } from '@lib/id';
import { idbDelete, idbGetAll, idbPut, STORE_OUTBOX } from '@lib/idb';

export type OutboxKind =
  | 'diary'
  | 'calendar-note'
  | 'calendar-entry-note'
  | 'plan'
  | 'workout';

export interface IOutboxItem {
  id: string;
  kind: OutboxKind;
  personId: string;
  /** Coalesce key so a later save replaces a pending one of the same thing. */
  key: string;
  method: 'POST' | 'PUT' | 'PATCH';
  path: string;
  body: unknown;
  createdAt: string;
}

export class QueuedSaveError extends Error {
  readonly queued = true;

  constructor() {
    super('queued');
    this.name = 'QueuedSaveError';
  }
}

export const isQueuedSave = (error: unknown): error is QueuedSaveError =>
  !!error &&
  typeof error === 'object' &&
  (error as QueuedSaveError).queued === true;

export const isNetworkError = (error: unknown): boolean => {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return true;
  }
  if (error instanceof TypeError) {
    return true;
  }
  const message = error instanceof Error ? error.message : String(error);

  return /failed to fetch|networkerror|load failed|network request failed/i.test(
    message,
  );
};

const listeners = new Set<() => void>();

const notify = () => listeners.forEach((listener) => listener());

export const subscribeOutbox = (listener: () => void): (() => void) => {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
};

export const listOutbox = (): Promise<IOutboxItem[]> =>
  idbGetAll<IOutboxItem>(STORE_OUTBOX).catch(() => []);

/** Replace any pending item with the same kind + person + key. */
export const enqueueOutbox = async (
  item: Omit<IOutboxItem, 'id' | 'createdAt'> & { id?: string },
): Promise<IOutboxItem> => {
  const existing = (await listOutbox()).find(
    (row) =>
      row.kind === item.kind &&
      row.personId === item.personId &&
      row.key === item.key,
  );
  const entry: IOutboxItem = {
    ...item,
    id: existing?.id ?? item.id ?? randomId(),
    createdAt: existing?.createdAt ?? new Date().toISOString(),
  };
  await idbPut(STORE_OUTBOX, entry);
  notify();

  return entry;
};

export const flushOutbox = async (): Promise<IOutboxItem[]> => {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return [];
  }
  const items = (await listOutbox()).sort((a, b) =>
    a.createdAt.localeCompare(b.createdAt),
  );
  const flushed: IOutboxItem[] = [];
  for (const item of items) {
    try {
      await request(item.method, item.path, item.body);
      await idbDelete(STORE_OUTBOX, item.id);
      flushed.push(item);
    } catch (error) {
      if (isNetworkError(error)) {
        break;
      }
      if (error instanceof ApiError && error.status >= 500) {
        break;
      }
      // A 4xx will not succeed on retry — drop it so the queue can move on.
      await idbDelete(STORE_OUTBOX, item.id);
    }
  }
  if (flushed.length > 0 || items.length > 0) {
    notify();
  }

  return flushed;
};

export const removeOutboxMatching = async (
  kind: OutboxKind,
  personId: string,
  key: string,
): Promise<void> => {
  const hit = (await listOutbox()).find(
    (row) => row.kind === kind && row.personId === personId && row.key === key,
  );
  if (!hit) {
    return;
  }
  await idbDelete(STORE_OUTBOX, hit.id);
  notify();
};

/** Run `send`; on a network failure queue `item` and throw `QueuedSaveError`. */
export const sendOrEnqueue = async <T>(
  send: () => Promise<T>,
  item: Omit<IOutboxItem, 'id' | 'createdAt'> & { id?: string },
): Promise<T> => {
  try {
    return await send();
  } catch (error) {
    if (isNetworkError(error)) {
      await enqueueOutbox(item);
      throw new QueuedSaveError();
    }
    throw error;
  }
};
