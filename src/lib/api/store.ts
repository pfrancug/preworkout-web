/**
 * Minimal request/response "live" resources: a subscriber fetches once, and
 * every mutation of the same resource refetches it and notifies all current
 * subscribers (replaces Firebase `onValue`).
 */

type Listener = (data: unknown) => void;

interface Resource {
  fetcher: () => Promise<unknown>;
  listeners: Set<Listener>;
}

const resources = new Map<string, Resource>();

export const subscribeResource = <T>(
  key: string,
  fetcher: () => Promise<T>,
  callback: (data: T) => void,
): (() => void) => {
  let resource = resources.get(key);
  if (!resource) {
    resource = { fetcher, listeners: new Set() };
    resources.set(key, resource);
  }
  resource.fetcher = fetcher;

  let active = true;
  const listener: Listener = (data) => {
    if (active) {
      callback(data as T);
    }
  };
  resource.listeners.add(listener);

  fetcher()
    .then(listener)
    .catch((err: unknown) => {
      console.error(`Failed to load ${key}`, err);
    });

  return () => {
    active = false;
    resource.listeners.delete(listener);
  };
};

/** Refetch a resource and push the result to its subscribers. Never throws. */
export const invalidateResource = async (key: string): Promise<void> => {
  const resource = resources.get(key);
  if (!resource || resource.listeners.size === 0) {
    return;
  }

  try {
    const data = await resource.fetcher();
    resource.listeners.forEach((listener) => listener(data));
  } catch (err) {
    console.error(`Failed to refresh ${key}`, err);
  }
};

/** Refetches every subscribed resource whose key starts with `prefix`. */
export const invalidateResourcePrefix = async (
  prefix: string,
): Promise<void> => {
  const keys = [...resources.keys()].filter((k) => k.startsWith(prefix));
  await Promise.all(keys.map((k) => invalidateResource(k)));
};
