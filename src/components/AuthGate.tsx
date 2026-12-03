import type { IAuthSession } from '@lib/api';
import type { ReactNode } from 'react';

import { Loader } from '@components/Loader';
import { TESTFLIGHT_URL } from '@constants/links';
import { ACTIVE_PERSON_STORAGE_KEY } from '@constants/owner';
import { appleSignInUrl } from '@lib/api';
import {
  clearCachedBootstrap,
  loadBootstrap,
  readCachedBootstrap,
} from '@lib/bootstrap';
import { takeQueryParam } from '@lib/url';
import { Dumbbell, Smartphone } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

type GateState = 'checking' | 'open' | 'locked';

const ORBITRY_FONT = 'Inter, "Segoe UI", system-ui, sans-serif' as const;

/** Page to come back to after Sign in with Apple (e.g. the OAuth consent screen). */
const returnPath = (): string | undefined => {
  const path = `${window.location.pathname}${window.location.search}`;

  return path === '/' ? undefined : path;
};

const applySession = (s: IAuthSession): boolean =>
  !s.required || s.authenticated;

/**
 * Sign-in screen of a deployed instance: Sign in with Apple. Locally the
 * server reports `required: false` and the app renders directly.
 *
 * Visual language follows the app theme (ember primary, Inter) with
 * PreWorkout branding.
 */
export const AuthGate = ({ children }: { children: ReactNode }) => {
  const { t } = useTranslation();
  const [cached] = useState(readCachedBootstrap);
  const [state, setState] = useState<GateState>(
    cached?.session.authenticated ? 'open' : 'checking',
  );
  const [apple, setApple] = useState(cached?.session.methods?.apple ?? false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const storedPersonId =
      localStorage.getItem(ACTIVE_PERSON_STORAGE_KEY) || undefined;
    loadBootstrap(storedPersonId)
      .then((data) => {
        if (cancelled) {
          return;
        }
        if (data.session.methods) {
          setApple(data.session.methods.apple);
        }
        const open = applySession(data.session);
        const authError = open ? null : takeQueryParam('auth_error');
        if (authError) {
          setError(
            t(`auth.errors.${authError}`, { defaultValue: t('auth.failed') }),
          );
        }
        if (!open) {
          clearCachedBootstrap();
        }
        setState(open ? 'open' : 'locked');
      })
      .catch(() => {
        if (cancelled) {
          return;
        }
        // Keep a cached signed-in shell on a transient failure; otherwise
        // show sign-in rather than flashing private data.
        setState(cached?.session.authenticated ? 'open' : 'locked');
      });

    return () => {
      cancelled = true;
    };
  }, [cached?.session.authenticated, t]);

  if (state === 'open') {
    return children;
  }
  if (state === 'checking') {
    return <Loader />;
  }

  return (
    <div
      style={{ fontFamily: ORBITRY_FONT }}
      className={
        'relative flex h-dvh items-center justify-center overflow-hidden bg-background px-4 py-8 text-foreground'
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
        className={
          'relative z-10 flex w-full max-w-md max-h-full flex-col gap-6'
        }
      >
        <header className={'flex flex-col items-center text-center'}>
          <div className={'flex items-center gap-3 sm:gap-3.5'}>
            <div
              className={
                'flex size-12 shrink-0 items-center justify-center rounded-[9px] bg-gradient-to-b from-primary to-primary-deep text-primary-foreground shadow-md sm:size-14 sm:rounded-[10px]'
              }
            >
              <Dumbbell aria-hidden={'true'} className={'size-7 sm:size-8'} />
            </div>
            <h1
              className={
                'text-[28px] font-semibold leading-none tracking-tight sm:text-[34px]'
              }
            >
              {t('app.name')}
            </h1>
          </div>
          <p
            className={
              'mt-3 max-w-[22rem] text-[13px] leading-snug text-muted-foreground sm:mt-3.5 sm:text-[14px]'
            }
          >
            {apple ? t('auth.descriptionApple') : t('auth.description')}
          </p>
        </header>

        {apple && (
          <a
            href={appleSignInUrl('signin', returnPath())}
            className={
              'inline-flex h-11 w-full items-center justify-center gap-2 rounded-md bg-white text-[13px] font-semibold text-black transition-colors hover:bg-white/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
            }
          >
            <svg
              aria-hidden={'true'}
              className={'size-4'}
              fill={'currentColor'}
              viewBox={'0 0 24 24'}
            >
              <path
                d={
                  'M16.37 12.62c-.02-2.3 1.88-3.4 1.96-3.46-1.07-1.56-2.73-1.77-3.32-1.8-1.41-.14-2.76.83-3.48.83-.72 0-1.82-.81-3-.79-1.54.02-2.97.9-3.76 2.28-1.6 2.78-.41 6.9 1.15 9.15.76 1.1 1.67 2.34 2.86 2.3 1.15-.05 1.58-.74 2.97-.74 1.38 0 1.77.74 2.98.72 1.23-.02 2.01-1.12 2.76-2.23.87-1.28 1.23-2.52 1.25-2.58-.03-.01-2.4-.92-2.42-3.66zM14.1 5.86c.63-.77 1.06-1.83.94-2.89-.91.04-2.02.61-2.67 1.37-.58.67-1.1 1.76-.96 2.8 1.02.08 2.06-.52 2.69-1.28z'
                }
              />
            </svg>
            {t('auth.apple')}
          </a>
        )}

        {error && <p className={'text-[13px] text-destructive'}>{error}</p>}

        <aside
          className={'rounded-lg border border-primary/30 bg-primary/10 p-4'}
        >
          <div className={'flex gap-3'}>
            <div
              className={
                'flex size-8 shrink-0 items-center justify-center rounded-md bg-gradient-to-b from-primary to-primary-deep text-primary-foreground'
              }
            >
              <Smartphone aria-hidden={'true'} className={'size-4'} />
            </div>
            <div className={'min-w-0 flex-1'}>
              <h2
                className={
                  'text-[14px] font-semibold leading-snug tracking-tight'
                }
              >
                {t('auth.iosNotice.headline')}
              </h2>
              <p
                className={
                  'mt-1 text-[12px] leading-relaxed text-muted-foreground'
                }
              >
                {t('auth.iosNotice.body')}
              </p>
              <a
                href={TESTFLIGHT_URL}
                rel={'noopener noreferrer'}
                target={'_blank'}
                className={
                  'mt-3 inline-flex h-8 items-center justify-center rounded-md bg-primary px-2.5 text-[12px] font-semibold text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
                }
              >
                {t('auth.iosNotice.cta')}
              </a>
            </div>
          </div>
        </aside>

        <p
          className={
            'text-center text-[12px] leading-relaxed text-muted-foreground'
          }
        >
          <span className={'block'}>{t('auth.aiNotice')}</span>
          <span className={'block'}>{t('auth.aiNoticeMore')}</span>
        </p>
      </div>
    </div>
  );
};
