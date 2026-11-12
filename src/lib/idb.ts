/** Tiny IndexedDB helper used by the exercise cache and the save outbox. */

const DB_NAME = 'preworkout';
const DB_VERSION = 1;

export const STORE_EXERCISES = 'exercises';
export const STORE_META = 'meta';
export const STORE_OUTBOX = 'outbox';

const open = (): Promise<IDBDatabase> =>
  new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_EXERCISES)) {
        db.createObjectStore(STORE_EXERCISES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META);
      }
      if (!db.objectStoreNames.contains(STORE_OUTBOX)) {
        db.createObjectStore(STORE_OUTBOX, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('IndexedDB open failed'));
  });

const reqOf = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('IndexedDB request failed'));
  });

export const idbGet = async <T>(
  store: string,
  key: IDBValidKey,
): Promise<T | undefined> => {
  const db = await open();
  try {
    return await reqOf(
      db.transaction(store, 'readonly').objectStore(store).get(key),
    );
  } finally {
    db.close();
  }
};

export const idbGetAll = async <T>(store: string): Promise<T[]> => {
  const db = await open();
  try {
    return await reqOf(
      db.transaction(store, 'readonly').objectStore(store).getAll(),
    );
  } finally {
    db.close();
  }
};

export const idbPut = async <T>(
  store: string,
  value: T,
  key?: IDBValidKey,
): Promise<void> => {
  const db = await open();
  try {
    const objectStore = db.transaction(store, 'readwrite').objectStore(store);
    await reqOf(
      key !== undefined ? objectStore.put(value, key) : objectStore.put(value),
    );
  } finally {
    db.close();
  }
};

export const idbPutAll = async <T>(
  store: string,
  values: T[],
  key?: (value: T) => IDBValidKey | undefined,
): Promise<void> => {
  const db = await open();
  try {
    const tx = db.transaction(store, 'readwrite');
    const objectStore = tx.objectStore(store);
    for (const value of values) {
      const k = key?.(value);
      if (k !== undefined) {
        objectStore.put(value, k);
      } else {
        objectStore.put(value);
      }
    }
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () =>
        reject(tx.error ?? new Error('IndexedDB write failed'));
      tx.onabort = () =>
        reject(tx.error ?? new Error('IndexedDB write aborted'));
    });
  } finally {
    db.close();
  }
};

export const idbDelete = async (
  store: string,
  keys: IDBValidKey | IDBValidKey[],
): Promise<void> => {
  const db = await open();
  try {
    const tx = db.transaction(store, 'readwrite');
    const objectStore = tx.objectStore(store);
    for (const key of Array.isArray(keys) ? keys : [keys]) {
      objectStore.delete(key);
    }
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () =>
        reject(tx.error ?? new Error('IndexedDB delete failed'));
      tx.onabort = () =>
        reject(tx.error ?? new Error('IndexedDB delete aborted'));
    });
  } finally {
    db.close();
  }
};

export const idbClear = async (store: string): Promise<void> => {
  const db = await open();
  try {
    await reqOf(db.transaction(store, 'readwrite').objectStore(store).clear());
  } finally {
    db.close();
  }
};
