import type { IOAuthRequestInfo } from '@lib/api';

import { decideOAuthRequest, getOAuthRequest } from '@lib/api';
import { Dumbbell, Loader2, ShieldCheck } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

const FONT = 'Inter, "Segoe UI", system-ui, sans-serif' as const;

/**
 * OAuth consent for an MCP client (reached from /api/oauth/authorize, signed
 * in through AuthGate). Same visual language as the sign-in screen.
 */
export const OAuthConsentPage = () => {
  const { t } = useTranslation();
  const search = window.location.search;
  const params = useMemo(
    () => Object.fromEntries(new URLSearchParams(search)),
    [search],
  );
  const [info, setInfo] = useState<IOAuthRequestInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getOAuthRequest(search)
      .then(setInfo)
      .catch((err: unknown) =>
        setError(err instanceof Error ? err.message : t('oauth.invalid')),
      );
  }, [search, t]);

  const decide = async (approve: boolean) => {
    setBusy(true);
    try {
      const { redirect } = await decideOAuthRequest(params, approve);
      window.location.assign(redirect);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('oauth.invalid'));
      setBusy(false);
    }
  };

  return (
    <div
      style={{ fontFamily: FONT }}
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
            'absolute inset-0 bg-[radial-gradient(ellipse_at_top,color-mix(in_srgb,var(--glow)_45%,transparent),transparent_40%)]'
          }
        />
      </div>

      <div className={'relative z-10 flex w-full max-w-md flex-col gap-5'}>
        <div className={'flex flex-col items-center text-center'}>
          <div
            className={
              'mb-3 flex size-12 items-center justify-center rounded-[7px] bg-gradient-to-b from-primary to-primary-deep text-primary-foreground shadow-md'
            }
          >
            <Dumbbell className={'size-7'} />
          </div>
          <p className={'text-[13px] font-semibold tracking-tight'}>
            {t('app.name')}
          </p>
          <h1 className={'mt-3 text-[22px] font-semibold tracking-tight'}>
            {t('oauth.title')}
          </h1>
        </div>

        <div
          className={'rounded-lg border border-border bg-card p-5 shadow-md'}
        >
          {error ? (
            <div className={'space-y-2'}>
              <p className={'text-[14px] font-semibold'}>
                {t('oauth.invalid')}
              </p>
              <p className={'text-[13px] text-destructive'}>{error}</p>
            </div>
          ) : !info ? (
            <Loader2
              className={'mx-auto size-6 animate-spin text-muted-foreground'}
            />
          ) : (
            <div className={'flex flex-col gap-4'}>
              <p className={'text-[15px] leading-snug'}>
                {t('oauth.request', { client: info.clientName })}
              </p>

              <div
                className={
                  'rounded-md border border-border bg-muted/50 p-3 text-[13px]'
                }
              >
                <p className={'flex items-center gap-2 font-semibold'}>
                  <ShieldCheck className={'size-4 text-primary'} />
                  {t('oauth.scopeTitle')}
                </p>
                <ul
                  className={
                    'mt-2 list-disc space-y-1 pl-5 text-muted-foreground'
                  }
                >
                  <li>{t('oauth.scopeWorkouts')}</li>
                  <li>{t('oauth.scopeDiary')}</li>
                  <li>{t('oauth.scopeGoals')}</li>
                  <li>{t('oauth.scopeExercises')}</li>
                </ul>
                <p className={'mt-2 text-muted-foreground'}>
                  {t('oauth.readOnly')}
                </p>
              </div>

              <p className={'text-[12px] text-muted-foreground'}>
                {t('oauth.redirect', { host: info.redirectHost })}
              </p>
              <p className={'text-[12px] text-muted-foreground'}>
                {t('oauth.revokeHint')}
              </p>

              <div className={'flex gap-3'}>
                <button
                  disabled={busy}
                  onClick={() => decide(false)}
                  type={'button'}
                  className={
                    'inline-flex h-11 flex-1 items-center justify-center rounded-md border border-border text-[13px] font-semibold transition-colors hover:bg-accent disabled:opacity-50'
                  }
                >
                  {t('oauth.deny')}
                </button>
                <button
                  disabled={busy}
                  onClick={() => decide(true)}
                  type={'button'}
                  className={
                    'inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-md bg-primary text-[13px] font-bold text-primary-foreground transition-colors hover:bg-primary-hover disabled:opacity-50'
                  }
                >
                  {busy && <Loader2 className={'size-4 animate-spin'} />}
                  {t('oauth.allow')}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
