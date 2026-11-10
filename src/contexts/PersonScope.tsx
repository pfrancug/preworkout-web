import type { ReactNode } from 'react';

import { DataProvider } from './DataProvider';
import { SettingsProvider } from './SettingsProvider';
import { useActivePerson } from './useActivePerson';

/**
 * Person-scoped providers. Keyed by the active person so switching people
 * remounts everything below (fresh loads, no state or pending saves leak).
 */
export const PersonScope = ({ children }: { children: ReactNode }) => {
  const { activePersonId, revision } = useActivePerson();

  return (
    <SettingsProvider key={`${activePersonId}:${revision}`}>
      <DataProvider>{children}</DataProvider>
    </SettingsProvider>
  );
};
