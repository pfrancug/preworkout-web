import type { IAllUserData } from './types';

import { personPath, request } from './http';

export const loadAllUserData = (personId: string): Promise<IAllUserData> =>
  request<IAllUserData>('GET', `${personPath(personId)}/export`);

export const importAllUserData = (
  personId: string,
  data: Partial<IAllUserData>,
): Promise<void> => request('POST', `${personPath(personId)}/import`, data);

/** Deletes all data of a person (profile, diary, calendar, categories, chat). */
export const deleteAllUserData = (personId: string): Promise<void> =>
  request('DELETE', `${personPath(personId)}/data`);
