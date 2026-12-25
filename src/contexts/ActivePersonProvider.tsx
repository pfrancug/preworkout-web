import type { IPerson } from '@lib/api';
import type { ReactNode } from 'react';

import { ACTIVE_PERSON_STORAGE_KEY, OWNER_ID } from '@constants/owner';
import { i18n } from '@i18n';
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

/** An account is one person: always its own profile, whatever was stored before. */
const ownerIdOf = (people: IPerson[]): string =>
  people.find((p) => p.isOwner)?.id ?? people[0]?.id ?? OWNER_ID;

export const ActivePersonProvider = ({ children }: { children: ReactNode }) => {
  const [people, setPeople] = useState<IPerson[]>(
    () => readCachedBootstrap()?.people ?? [],
  );
  const [activePersonId, setActiveId] = useState<string>(readStoredPersonId);
  const [revision, setRevision] = useState(0);

  const applyPeople = useCallback((loaded: IPerson[]) => {
    setPeople(loaded);
    const ownerId = ownerIdOf(loaded);
    storePersonId(ownerId);
    setActiveId(ownerId);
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
            toast.error(i18n.t('common.peopleLoadError'));
            setPeople((current) => current);
            setActiveId((current) => current || OWNER_ID);
          }),
      );
  }, [applyPeople]);

  const refreshPeople = useCallback(async () => {
    applyPeople(await listPeople());
  }, [applyPeople]);

  const reloadActivePerson = useCallback(() => {
    setRevision((r) => r + 1);
  }, []);

  const value = useMemo(
    () => ({
      people,
      activePersonId,
      activePerson: people.find((p) => p.id === activePersonId) ?? null,
      revision,
      refreshPeople,
      reloadActivePerson,
    }),
    [people, activePersonId, revision, refreshPeople, reloadActivePerson],
  );

  return (
    <ActivePersonContext.Provider value={value}>
      {children}
    </ActivePersonContext.Provider>
  );
};
