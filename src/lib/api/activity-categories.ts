import type { IActivityCategory } from './types';

import { personPath, request } from './http';
import { invalidateResource, subscribeResource } from './store';

const key = (personId: string) => `categories:${personId}`;

/** Returns null while the person never saved categories. */
export const loadActivityCategories = (
  personId: string,
): Promise<IActivityCategory[] | null> =>
  request<IActivityCategory[] | null>(
    'GET',
    `${personPath(personId)}/categories`,
  );

export const saveActivityCategories = async (
  personId: string,
  categories: IActivityCategory[],
): Promise<void> => {
  await request('PUT', `${personPath(personId)}/categories`, categories);
  await invalidateResource(key(personId));
};

/** Subscribe to categories; seeds `defaultCategories` on first use. */
export const subscribeToActivityCategories = (
  personId: string,
  callback: (data: IActivityCategory[]) => void,
  defaultCategories: IActivityCategory[],
): (() => void) =>
  subscribeResource(
    key(personId),
    async () => {
      const categories = await loadActivityCategories(personId);
      if (categories !== null) {
        return categories;
      }
      await request(
        'PUT',
        `${personPath(personId)}/categories`,
        defaultCategories,
      );

      return defaultCategories;
    },
    callback,
  );
