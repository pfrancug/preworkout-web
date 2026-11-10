import { useContext } from 'react';

import { ActivePersonContext } from './ActivePersonContext';

export const useActivePerson = () => {
  const context = useContext(ActivePersonContext);
  if (!context) {
    throw new Error(
      'useActivePerson must be used within an ActivePersonProvider',
    );
  }

  return context;
};
