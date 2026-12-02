import type { IOAuthRequestInfo } from '@lib/api';

import { decideOAuthRequest, getOAuthRequest } from '@lib/api';
import { Dumbbell, Loader2, ShieldCheck } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

const FONT = 'Inter, "Segoe UI", system-ui, sans-serif' as const;

/**
 * OAuth consent for an MCP client (reached from /api/oauth/authorize, signed
 * in through AuthGate). Same dark visual language as the sign-in screen.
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
        'relative flex min-h-dvh items-center justify-center overflow-hidden bg-[#09090b] px-4 py-10 text-[#f4f4f7]'
      }
    >
      <div
        aria-hidden={'true'}
        className={
          'pointer-events-none absolute -top-28 left-1/2 h-[28rem] w-[36rem] -translate-x-1/2 rounded-full bg-[#8aa4ff]/20 blur-3xl'
        }
      />

      <div className={'relative z-10 flex w-full max-w-md flex-col gap-5'}>
        <div className={'flex flex-col items-center text-center'}>
          <div
            className={
              'mb-3 flex size-12 items-center justify-center rounded-[7px] bg-gradient-to-b from-[#8aa4ff] to-[#6c84f0] text-[#0b0b14] shadow-[0_8px_24px_rgba(0,0,0,0.32)]'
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
          className={
            'rounded-lg border border-white/[0.13] bg-[rgba(18,18,24,0.9)] p-5 shadow-[0_8px_24px_rgba(0,0,0,0.32)]'
          }
        >
          {error ? (
            <div className={'space-y-2'}>
              <p className={'text-[14px] font-semibold'}>
                {t('oauth.invalid')}
              </p>
              <p className={'text-[13px] text-[#fb7185]'}>{error}</p>
            </div>
          ) : !info ? (
            <Loader2 className={'mx-auto size-6 animate-spin text-[#8b8b9c]'} />
          ) : (
            <div className={'flex flex-col gap-4'}>
              <p className={'text-[15px] leading-snug'}>
                {t('oauth.request', { client: info.clientName })}
              </p>

              <div
                className={
                  'rounded-md border border-white/[0.1] bg-white/[0.03] p-3 text-[13px]'
                }
              >
                <p className={'flex items-center gap-2 font-semibold'}>
                  <ShieldCheck className={'size-4 text-[#8aa4ff]'} />
                  {t('oauth.scopeTitle')}
                </p>
                <ul className={'mt-2 list-disc space-y-1 pl-5 text-[#c8c8d4]'}>
                  <li>{t('oauth.scopeWorkouts')}</li>
                  <li>{t('oauth.scopeDiary')}</li>
                  <li>{t('oauth.scopeGoals')}</li>
                  <li>{t('oauth.scopeExercises')}</li>
                </ul>
                <p className={'mt-2 text-[#8b8b9c]'}>{t('oauth.readOnly')}</p>
              </div>

              <p className={'text-[12px] text-[#8b8b9c]'}>
                {t('oauth.redirect', { host: info.redirectHost })}
              </p>
              <p className={'text-[12px] text-[#8b8b9c]'}>
                {t('oauth.revokeHint')}
              </p>

              <div className={'flex gap-3'}>
                <button
                  disabled={busy}
                  onClick={() => decide(false)}
                  type={'button'}
                  className={
                    'inline-flex h-11 flex-1 items-center justify-center rounded-md border border-white/[0.18] text-[13px] font-semibold transition-colors hover:bg-white/[0.06] disabled:opacity-50'
                  }
                >
                  {t('oauth.deny')}
                </button>
                <button
                  disabled={busy}
                  onClick={() => decide(true)}
                  type={'button'}
                  className={
                    'inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-md bg-gradient-to-b from-[#8aa4ff] to-[#6c84f0] text-[13px] font-bold text-[#0b0b14] transition-[filter] hover:brightness-110 disabled:opacity-50'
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
