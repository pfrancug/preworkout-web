import type { StateChipProps } from './types';

import { cn } from '@lib/utils';

import { TONE } from './tone';

/** Small pill with a coloured dot (live / unreachable / ...). */
export const StateChip = ({ tone, label }: StateChipProps) => (
  <span
    className={cn(
      'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-semibold',
      TONE[tone].chip,
      TONE[tone].text,
    )}
  >
    <span className={cn('h-1.5 w-1.5 rounded-full', TONE[tone].dot)} />
    {label}
  </span>
);
