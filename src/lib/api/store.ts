/**
 * Minimal request/response "live" resources: a subscriber fetches once, and
 * every mutation of the same resource refetches it and notifies all current
 * subscribers (replaces Firebase `onValue`).
 *
 * Failures are not swallowed: a subscriber that passes `onError` hears about
 * every failed load/refresh (`Error`) and every success (`null`, sent just
 * before the data), so callers can show an error state instead of looking
 * like an endless load or an empty list. The failure is still logged.
 */

type DataListener = (data: unknown) => void;
export type ResourceErrorListener = (error: Error | null) => void;

interface Subscriber {
  onData: DataListener;
  onError?: ResourceErrorListener;
}

interface Resource {
  fetcher: () => Promise<unknown>;
  subscribers: Set<Subscriber>;
}

const resources = new Map<string, Resource>();

const fetchAndNotify = async (
  key: string,
  resource: Resource,
  action: 'load' | 'refresh',
): Promise<void> => {
  try {
    const data = await resource.fetcher();
    resource.subscribers.forEach((subscriber) => {
      subscriber.onError?.(null);
      subscriber.onData(data);
    });
  } catch (err) {
    console.error(`Failed to ${action} ${key}`, err);
    const error = err instanceof Error ? err : new Error(String(err));
    resource.subscribers.forEach((subscriber) => subscriber.onError?.(error));
  }
};

export const subscribeResource = <T>(
  key: string,
  fetcher: () => Promise<T>,
  callback: (data: T) => void,
  onError?: ResourceErrorListener,
): (() => void) => {
  let resource = resources.get(key);
  if (!resource) {
    resource = { fetcher, subscribers: new Set() };
    resources.set(key, resource);
  }
  resource.fetcher = fetcher;

  let active = true;
  const subscriber: Subscriber = {
    onData: (data) => {
      if (active) {
        callback(data as T);
      }
    },
    onError: onError
      ? (error) => {
          if (active) {
            onError(error);
          }
        }
      : undefined,
  };
  resource.subscribers.add(subscriber);

  void fetchAndNotify(key, resource, 'load');

  return () => {
    active = false;
    resource.subscribers.delete(subscriber);
  };
};

/** Refetch a resource and push the result to its subscribers. Never throws. */
export const invalidateResource = async (key: string): Promise<void> => {
  const resource = resources.get(key);
  if (!resource || resource.subscribers.size === 0) {
    return;
  }

  await fetchAndNotify(key, resource, 'refresh');
};

/** Refetches every subscribed resource whose key starts with `prefix`. */
export const invalidateResourcePrefix = async (
  prefix: string,
): Promise<void> => {
  const keys = [...resources.keys()].filter((k) => k.startsWith(prefix));
  await Promise.all(keys.map((k) => invalidateResource(k)));
};
