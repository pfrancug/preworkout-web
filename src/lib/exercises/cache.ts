import type { IExercise, IExerciseSync } from '@lib/api/types';

import { ApiError, fetchExerciseSync } from '@lib/api/http';
import {
  idbClear,
  idbDelete,
  idbGet,
  idbGetAll,
  idbPut,
  idbPutAll,
  STORE_EXERCISES,
  STORE_META,
} from '@lib/idb';

const META_KEY = 'exercises';

export interface IExerciseCacheMeta {
  etag: string;
  updatedAt: string;
  count: number;
}

const byName = (exercises: IExercise[]): IExercise[] =>
  [...exercises].sort((a, b) => a.name.localeCompare(b.name));

export const readCachedExercises = async (): Promise<IExercise[] | null> => {
  try {
    const rows = await idbGetAll<IExercise>(STORE_EXERCISES);

    return rows.length > 0 ? byName(rows) : null;
  } catch {
    return null;
  }
};

export const readExerciseCacheMeta = (): Promise<
  IExerciseCacheMeta | undefined
> => idbGet<IExerciseCacheMeta>(STORE_META, META_KEY);

const writeCache = async (
  exercises: IExercise[],
  meta: IExerciseCacheMeta,
): Promise<IExercise[]> => {
  const list = byName(exercises);
  await idbClear(STORE_EXERCISES);
  if (list.length > 0) {
    await idbPutAll(STORE_EXERCISES, list);
  }
  await idbPut(STORE_META, meta, META_KEY);

  return list;
};

export const applyExerciseDelta = async (
  sync: IExerciseSync,
  current: IExercise[],
): Promise<IExercise[]> => {
  const map = new Map(current.map((exercise) => [exercise.id, exercise]));
  for (const id of sync.deleted) {
    map.delete(id);
  }
  for (const exercise of sync.changed) {
    if (exercise.deletedAt) {
      map.delete(exercise.id);
    } else {
      map.set(exercise.id, exercise);
    }
  }

  return writeCache(byName([...map.values()]), {
    etag: sync.etag,
    updatedAt: sync.updatedAt,
    count: sync.count,
  });
};

export const upsertCachedExercise = async (
  exercise: IExercise,
): Promise<void> => {
  await idbPut(STORE_EXERCISES, exercise);
};

export const removeCachedExercise = async (id: string): Promise<void> => {
  await idbDelete(STORE_EXERCISES, id);
};

/** Pull library changes. Uses the IndexedDB copy when offline or on 304. */
export const syncExerciseLibrary = async (): Promise<IExercise[]> => {
  const cached = (await readCachedExercises()) ?? [];
  const meta = await readExerciseCacheMeta();

  try {
    const res = await fetchExerciseSync(
      meta?.updatedAt ?? null,
      meta?.etag ?? null,
    );
    if (res.status === 401) {
      window.location.reload();
      throw new ApiError(401, 'Unauthorized');
    }
    if (res.status === 304) {
      return cached;
    }
    if (res.status < 200 || res.status >= 300) {
      if (cached.length > 0) {
        return cached;
      }
      throw new ApiError(
        res.status,
        `API GET /exercises/sync failed (${res.status})`,
      );
    }
    const data = res.body as IExerciseSync;
    const etag = res.etag ?? data.etag;

    return applyExerciseDelta({ ...data, etag }, cached);
  } catch (error) {
    if (cached.length > 0) {
      return cached;
    }
    throw error;
  }
};
