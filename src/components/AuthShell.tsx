import type { AuthShellProps } from './types';

import { cn } from '@lib/utils';

/**
 * Shared full-screen shell for the sign-in screen (AuthGate) and the OAuth
 * consent screen (OAuthConsentPage): ember glow background, centered
 * max-w-md column. Font comes from the app stylesheet (Geist Variable on
 * <html>), so no per-screen font override is needed.
 */
export const AuthShell = ({ children, className }: AuthShellProps) => (
  <div
    className={
      'relative flex min-h-dvh items-center justify-center overflow-hidden bg-background px-4 py-10 text-foreground'
    }
  >
    <div
      aria-hidden={'true'}
      className={'pointer-events-none absolute inset-0 overflow-hidden'}
    >
      <div
        className={
          'absolute -top-36 left-1/2 h-[16rem] w-[22rem] -translate-x-1/2 rounded-full bg-primary/8 blur-[80px]'
        }
      />
      <div
        className={
          'absolute -bottom-24 -right-16 h-80 w-80 rounded-full bg-primary/15 blur-3xl'
        }
      />
      <div
        className={
          'absolute inset-0 bg-[radial-gradient(ellipse_at_top,color-mix(in_srgb,var(--glow)_45%,transparent),transparent_40%)]'
        }
      />
    </div>

    <div
      className={cn('relative z-10 flex w-full max-w-md flex-col', className)}
    >
      {children}
    </div>
  </div>
);
