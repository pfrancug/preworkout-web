import type { IUserPreferences, IUserSettings } from './types';

import { personPath, request } from './http';

export const loadUserSettings = (
  personId: string,
): Promise<IUserSettings | null> =>
  request<IUserSettings | null>('GET', `${personPath(personId)}/settings`);

export const saveUserSettings = (
  personId: string,
  settings: IUserSettings,
): Promise<void> =>
  request('PUT', `${personPath(personId)}/settings`, settings);

/** App/UI preferences of the owner (not per person). */
export const loadPreferences = (): Promise<IUserPreferences | null> =>
  request<IUserPreferences | null>('GET', '/preferences');

export const savePreferences = (preferences: IUserPreferences): Promise<void> =>
  request('PUT', '/preferences', preferences);
