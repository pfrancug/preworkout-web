import type { IBootstrap } from '@lib/api';

import { getBootstrap } from '@lib/api';

const STORAGE_KEY = 'preworkout:bootstrap';

export const readCachedBootstrap = (): IBootstrap | null => {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as IBootstrap;
    if (!parsed?.session?.authenticated) {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
};

export const writeCachedBootstrap = (data: IBootstrap) => {
  try {
    if (!data.session.authenticated) {
      sessionStorage.removeItem(STORAGE_KEY);

      return;
    }
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // private mode / quota
  }
};

export const clearCachedBootstrap = () => {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // storage unavailable
  }
};

let inflight: Promise<IBootstrap> | null = null;

/** One in-flight bootstrap request shared by AuthGate and the providers. */
export const loadBootstrap = (personId?: string): Promise<IBootstrap> => {
  if (!inflight) {
    inflight = getBootstrap(personId)
      .then((data) => {
        if (data.session.authenticated) {
          writeCachedBootstrap(data);
        } else {
          clearCachedBootstrap();
        }

        return data;
      })
      .finally(() => {
        inflight = null;
      });
  }

  return inflight;
};
