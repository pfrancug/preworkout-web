import type { IPerson, IPersonInput } from './types';

import { personPath, request } from './http';

/** Owner first, then people in creation order. */
export const listPeople = (): Promise<IPerson[]> =>
  request<IPerson[]>('GET', '/people');

export const createPerson = (input: IPersonInput): Promise<IPerson> =>
  request<IPerson>('POST', '/people', input);

export const updatePerson = (
  personId: string,
  input: IPersonInput,
): Promise<IPerson> => request<IPerson>('PATCH', personPath(personId), input);

/** Deletes a person and all their data (the owner cannot be deleted). */
export const deletePerson = (personId: string): Promise<void> =>
  request('DELETE', personPath(personId));
