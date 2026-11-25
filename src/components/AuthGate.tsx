import type { IAuthSession } from '@lib/api';
import type { FormEvent, ReactNode } from 'react';

import { Button } from '@components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@components/ui/card';
import { Input } from '@components/ui/input';
import { Label } from '@components/ui/label';
import { appleSignInUrl } from '@lib/api';
import { takeQueryParam } from '@lib/url';
import { Dumbbell } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

type GateState = 'checking' | 'open' | 'locked';

/**
 * Sign-in screen of a deployed instance: Sign in with Apple and/or the
 * temporary shared password (`APP_PASSWORD`). Locally the server reports
 * `required: false` and the app renders directly.
 */
export const AuthGate = ({ children }: { children: ReactNode }) => {
  const { t } = useTranslation();
  const [state, setState] = useState<GateState>('checking');
  const [methods, setMethods] = useState({ apple: false, password: true });
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/auth/session')
      .then((res) => (res.ok ? res.json() : null))
      .then((s: IAuthSession | null) => {
        if (cancelled) {
          return;
        }
        if (s?.methods) {
          setMethods(s.methods);
        }
        const open = !s || !s.required || s.authenticated;
        // Signed in: the page that was redirected to shows its own error.
        const authError = open ? null : takeQueryParam('auth_error');
        if (authError) {
          setError(
            t(`auth.errors.${authError}`, { defaultValue: t('auth.failed') }),
          );
        }
        setState(open ? 'open' : 'locked');
      })
      .catch(() => !cancelled && setState('open'));

    return () => {
      cancelled = true;
    };
  }, [t]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/login', {
        body: JSON.stringify({ password }),
        headers: { 'Content-Type': 'application/json' },
        method: 'POST',
      });
      if (res.ok) {
        setState('open');

        return;
      }
      setError(res.status === 401 ? t('auth.invalid') : t('auth.failed'));
    } catch {
      setError(t('auth.failed'));
    } finally {
      setBusy(false);
    }
  };

  if (state === 'open') {
    return children;
  }
  if (state === 'checking') {
    return null;
  }

  return (
    <div className={'flex min-h-dvh items-center justify-center p-4'}>
      <Card className={'w-full max-w-sm'}>
        <CardHeader className={'items-center text-center'}>
          <div
            className={
              'mb-2 flex size-12 items-center justify-center rounded-xl bg-gradient-to-br from-primary-hover via-primary to-primary-deep text-primary-foreground'
            }
          >
            <Dumbbell className={'size-7'} />
          </div>

          <CardTitle>{t('auth.title')}</CardTitle>

          <CardDescription>
            {methods.apple ? t('auth.descriptionApple') : t('auth.description')}
          </CardDescription>
        </CardHeader>

        <CardContent className={'flex flex-col gap-4'}>
          {methods.apple && (
            <Button
              asChild
              className={
                'bg-black text-white hover:bg-black/85 dark:bg-white dark:text-black dark:hover:bg-white/85'
              }
            >
              <a href={appleSignInUrl('signin')}>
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
            </Button>
          )}

          {methods.apple && methods.password && (
            <div
              className={
                'flex items-center gap-3 text-xs text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border'
              }
            >
              {t('auth.or')}
            </div>
          )}

          {methods.password && (
            <form className={'flex flex-col gap-3'} onSubmit={submit}>
              <Label htmlFor={'app-password'}>{t('auth.password')}</Label>

              <Input
                autoComplete={'current-password'}
                autoFocus={!methods.apple}
                id={'app-password'}
                onChange={(e) => setPassword(e.target.value)}
                type={'password'}
                value={password}
              />

              <Button
                disabled={busy || !password}
                type={'submit'}
                variant={methods.apple ? 'outline' : 'default'}
              >
                {t('auth.submit')}
              </Button>
            </form>
          )}

          {error && <p className={'text-sm text-destructive'}>{error}</p>}
        </CardContent>
      </Card>
    </div>
  );
};
