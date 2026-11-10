import type { IPerson } from '@lib/api';

import { createContext } from 'react';

export interface ActivePersonContextValue {
  /** Owner first, then people in creation order. */
  people: IPerson[];
  /** Person whose data the whole app operates on (defaults to the owner). */
  activePersonId: string;
  activePerson: IPerson | null;
  /** Bumped by `reloadActivePerson()`; part of the person-scoped tree key. */
  revision: number;
  setActivePersonId: (personId: string) => void;
  refreshPeople: () => Promise<void>;
  /** Remount the person-scoped providers (e.g. after editing the active person in /admin). */
  reloadActivePerson: () => void;
}

export const ActivePersonContext =
  createContext<ActivePersonContextValue | null>(null);
