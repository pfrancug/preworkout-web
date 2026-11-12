import type { IRowData } from './types';

import { sendOrEnqueue } from '@lib/outbox/outbox';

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
  const path = `${personPath(personId)}/diary`;
  await sendOrEnqueue(() => request('PUT', path, sorted), {
    kind: 'diary',
    personId,
    key: 'full',
    method: 'PUT',
    path,
    body: sorted,
  });
  await invalidateAnalytics(personId);
};
