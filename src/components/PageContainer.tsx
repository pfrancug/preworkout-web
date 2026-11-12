import type { ReactNode } from 'react';

import { cn } from '@lib/utils';

const WIDTH = {
  /** Diary, calendar, dashboard, chat, calculator, settings. */
  narrow: 'max-w-3xl',
  /** Reports, plan/workout views, some editors. */
  medium: 'max-w-4xl',
  /** Plans, workouts, exercises, muscles, larger editors. */
  wide: 'max-w-5xl',
  /** Admin. */
  xl: 'max-w-6xl',
} as const;

export type PageWidth = keyof typeof WIDTH;

/** Centered page column — the shared max-width wrapper for app pages. */
export const PageContainer = ({
  width = 'wide',
  className,
  children,
}: {
  width?: PageWidth;
  className?: string;
  children: ReactNode;
}) => (
  <div
    className={cn(
      'mx-auto flex w-full flex-1 flex-col',
      WIDTH[width],
      className,
    )}
  >
    {children}
  </div>
);
