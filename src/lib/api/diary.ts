import type { IRowData } from './types';

import { invalidateAnalytics } from './analytics';
import { personPath, request } from './http';

export const loadUserData = (personId: string): Promise<IRowData[]> =>
  request<IRowData[]>('GET', `${personPath(personId)}/diary`);

/** Replaces the whole diary of a person. */
export const saveUserData = async (
  personId: string,
  data: IRowData[],
): Promise<void> => {
  const sorted = [...data].sort((a, b) => a.date.localeCompare(b.date));

  await request('PUT', `${personPath(personId)}/diary`, sorted);
  await invalidateAnalytics(personId);
};
