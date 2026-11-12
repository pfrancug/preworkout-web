import type { ReactNode } from 'react';

import { cn } from '@lib/utils';

/** Centered page column. Every app page uses this same max-w-5xl width. */
export const PageContainer = ({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) => (
  <div
    className={cn('mx-auto flex w-full max-w-5xl flex-1 flex-col', className)}
  >
    {children}
  </div>
);
