import type { IActivityCategory } from '@lib/api';

import { useActivePerson } from '@contexts/useActivePerson';
import { loadActivityCategories } from '@lib/api';
import { useEffect, useState } from 'react';

/** Read-only activity categories of the active person (no default seeding). */
export const useActivityCategoryList = (): IActivityCategory[] => {
  const { activePersonId } = useActivePerson();
  const [categories, setCategories] = useState<IActivityCategory[]>([]);

  useEffect(() => {
    let cancelled = false;
    loadActivityCategories(activePersonId)
      .then((list) => !cancelled && setCategories(list ?? []))
      .catch(() => !cancelled && setCategories([]));

    return () => {
      cancelled = true;
    };
  }, [activePersonId]);

  return categories;
};
