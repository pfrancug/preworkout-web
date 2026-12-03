import type { IPerson, IUserPreferences, IUserSettings } from './types';

import { idbClear, STORE_EXERCISES, STORE_META } from '@lib/idb';

import { request } from './http';

export interface IAccount {
  id: string;
  name: string;
  email: string | null;
  appleLinked: boolean;
  /** Owner account (all data from before accounts); cannot be deleted. */
  isAdmin: boolean;
}

export interface IAuthSession {
  required: boolean;
  authenticated: boolean;
  user: IAccount | null;
  /** Sign-in methods offered on this deploy. */
  methods?: { apple: boolean; password: boolean };
}

export const getAuthSession = () =>
  request<IAuthSession>('GET', '/auth/session');

/** Session plus the people/settings/preferences needed to render the app shell. */
export interface IBootstrap {
  session: IAuthSession;
  people: IPerson[];
  preferences: IUserPreferences | null;
  settings: IUserSettings | null;
  personId?: string | null;
}

export const getBootstrap = (personId?: string) => {
  const query = personId ? `?personId=${encodeURIComponent(personId)}` : '';

  return request<IBootstrap>('GET', `/auth/bootstrap${query}`);
};

export const logout = () => request('POST', '/auth/logout');

export const deleteAccount = () =>
  request('DELETE', '/auth/account', { confirm: true });

/** Starts the web Sign in with Apple redirect (`link` = add Apple to this account). */
export const appleSignInUrl = (mode: 'signin' | 'link', returnTo?: string) =>
  `/api/auth/apple/start?mode=${mode}${
    returnTo ? `&return=${encodeURIComponent(returnTo)}` : ''
  }`;

/** Drops the previous account's cached data (keeps language and unsent saves). */
export const clearLocalAccountData = async () => {
  const keep = new Set(['i18nextLng']);
  for (const key of Object.keys(localStorage)) {
    if (!keep.has(key)) {
      localStorage.removeItem(key);
    }
  }
  try {
    sessionStorage.removeItem('preworkout:bootstrap');
  } catch {
    // storage unavailable
  }
  await Promise.all([idbClear(STORE_EXERCISES), idbClear(STORE_META)]).catch(
    () => undefined,
  );
};
