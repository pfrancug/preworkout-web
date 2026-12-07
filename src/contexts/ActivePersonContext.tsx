import type { ActivePersonContextValue } from './types';

import { createContext } from 'react';

export const ActivePersonContext =
  createContext<ActivePersonContextValue | null>(null);
