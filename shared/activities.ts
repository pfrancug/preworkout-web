import type { IActivityCategory } from './types.ts';

/**
 * Activity categories of a new profile. The ids and names are stored: clients
 * localize the names by their stored value.
 */
export const DEFAULT_CATEGORIES: IActivityCategory[] = [
  { id: 'run', icon: 'footprints', name: 'Run', color: 'green' },
  { id: 'workout', icon: 'dumbbell', name: 'Workout', color: 'orange' },
  {
    id: 'personal-training',
    icon: 'heart-pulse',
    name: 'Personal Training',
    color: 'sky',
  },
];
