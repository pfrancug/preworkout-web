import type { IPerson } from '@lib/api';
import type { ReactNode } from 'react';

import { ACTIVE_PERSON_STORAGE_KEY, OWNER_ID } from '@constants/owner';
import { listPeople } from '@lib/api';
import { loadBootstrap, readCachedBootstrap } from '@lib/bootstrap';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';

import { ActivePersonContext } from './ActivePersonContext';

const readStoredPersonId = (): string =>
  localStorage.getItem(ACTIVE_PERSON_STORAGE_KEY) || OWNER_ID;

const storePersonId = (personId: string) => {
  localStorage.setItem(ACTIVE_PERSON_STORAGE_KEY, personId);
};

/** Keep the requested id if that person exists, otherwise fall back to the account's own profile. */
const resolvePersonId = (people: IPerson[], personId: string): string =>
  people.some((p) => p.id === personId)
    ? personId
    : (people.find((p) => p.isOwner)?.id ?? people[0]?.id ?? OWNER_ID);

export const ActivePersonProvider = ({ children }: { children: ReactNode }) => {
  const [people, setPeople] = useState<IPerson[]>(
    () => readCachedBootstrap()?.people ?? [],
  );
  const [activePersonId, setActiveId] = useState<string>(readStoredPersonId);
  const [revision, setRevision] = useState(0);

  const applyPeople = useCallback((loaded: IPerson[]) => {
    setPeople(loaded);
    setActiveId((current) => {
      const resolved = resolvePersonId(loaded, current);
      storePersonId(resolved);

      return resolved;
    });
  }, []);

  useEffect(() => {
    const storedPersonId = readStoredPersonId();
    loadBootstrap(storedPersonId)
      .then((data) => {
        if (data.session.authenticated) {
          applyPeople(data.people);

          return;
        }

        return listPeople().then(applyPeople);
      })
      .catch(() =>
        listPeople()
          .then(applyPeople)
          .catch(() => {
            toast.error(
              'Failed to load people. Is the local API server running (npm run dev:server)?',
            );
            setPeople((current) => current);
            setActiveId((current) => current || OWNER_ID);
          }),
      );
  }, [applyPeople]);

  const refreshPeople = useCallback(async () => {
    applyPeople(await listPeople());
  }, [applyPeople]);

  const setActivePersonId = useCallback(
    (personId: string) => {
      const resolved = resolvePersonId(people, personId);
      storePersonId(resolved);
      setActiveId(resolved);
    },
    [people],
  );

  const reloadActivePerson = useCallback(() => {
    setRevision((r) => r + 1);
  }, []);

  const value = useMemo(
    () => ({
      people,
      activePersonId,
      activePerson: people.find((p) => p.id === activePersonId) ?? null,
      revision,
      setActivePersonId,
      refreshPeople,
      reloadActivePerson,
    }),
    [
      people,
      activePersonId,
      revision,
      setActivePersonId,
      refreshPeople,
      reloadActivePerson,
    ],
  );

  return (
    <ActivePersonContext.Provider value={value}>
      {children}
    </ActivePersonContext.Provider>
  );
};
