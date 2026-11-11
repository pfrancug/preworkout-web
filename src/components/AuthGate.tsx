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
import { Dumbbell } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

type GateState = 'checking' | 'open' | 'locked';

/**
 * Shared-password gate of a deployed instance (`APP_PASSWORD` on the server).
 * Locally the server reports `required: false` and the app renders directly.
 */
export const AuthGate = ({ children }: { children: ReactNode }) => {
  const { t } = useTranslation();
  const [state, setState] = useState<GateState>('checking');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/auth/session')
      .then((res) => (res.ok ? res.json() : null))
      .then((s: { required?: boolean; authenticated?: boolean } | null) => {
        if (!cancelled) {
          setState(!s || !s.required || s.authenticated ? 'open' : 'locked');
        }
      })
      .catch(() => !cancelled && setState('open'));

    return () => {
      cancelled = true;
    };
  }, []);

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

          <CardDescription>{t('auth.description')}</CardDescription>
        </CardHeader>

        <CardContent>
          <form className={'flex flex-col gap-3'} onSubmit={submit}>
            <Label htmlFor={'app-password'}>{t('auth.password')}</Label>

            <Input
              autoFocus
              autoComplete={'current-password'}
              id={'app-password'}
              onChange={(e) => setPassword(e.target.value)}
              type={'password'}
              value={password}
            />

            {error && <p className={'text-sm text-destructive'}>{error}</p>}

            <Button disabled={busy || !password} type={'submit'}>
              {t('auth.submit')}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
};
