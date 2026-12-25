import type { IPerson } from './types';

import { request } from './http';

/** Owner first, then people in creation order. */
export const listPeople = (): Promise<IPerson[]> =>
  request<IPerson[]>('GET', '/people');
