import type { IRow } from '@app-types/types';

import { createContext, type Dispatch, type SetStateAction } from 'react';

interface DataContextType {
  dataSet: IRow[] | null;
  setDataSet: Dispatch<SetStateAction<IRow[] | null>>;
  isLoading: boolean;
  /** True when the local diary draft differs from the last server copy. */
  dirty: boolean;
  saving: boolean;
  /** Persist the local diary draft to the server and clear it. */
  save: () => Promise<void>;
}

export const DataContext = createContext<DataContextType | null>(null);
