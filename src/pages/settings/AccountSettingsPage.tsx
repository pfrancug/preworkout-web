import type { IAccount, IAuthSession } from '@lib/api';

import { PageContainer } from '@components/PageContainer';
import { Button } from '@components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@components/ui/dialog';
import {
  appleSignInUrl,
  clearLocalAccountData,
  deleteAccount,
  getAuthSession,
  logout,
} from '@lib/api';
import { takeQueryParam } from '@lib/url';
import { CheckCircle2, Loader2, LogOut, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

/** Account: Apple link status, sign out, account deletion. */
export const AccountSettingsPage = () => {
  const { t } = useTranslation();
  const [session, setSession] = useState<IAuthSession | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const linked = takeQueryParam('linked');
    const authError = takeQueryParam('auth_error');
    if (linked) {
      toast.success(t('settings.account.linked'));
    }
    if (authError) {
      toast.error(
        t(`auth.errors.${authError}`, { defaultValue: t('auth.failed') }),
      );
    }
    getAuthSession()
      .then(setSession)
      .catch(() => toast.error(t('common.error')));
  }, [t]);

  const user: IAccount | null = session?.user ?? null;

  const signOut = async () => {
    setBusy(true);
    try {
      await logout();
    } finally {
      await clearLocalAccountData();
      window.location.assign('/');
    }
  };

  const removeAccount = async () => {
    setBusy(true);
    try {
      await deleteAccount();
      await clearLocalAccountData();
      window.location.assign('/');
    } catch {
      toast.error(t('settings.account.deleteFailed'));
      setBusy(false);
    }
  };

  return (
    <PageContainer className={'gap-4 p-4 lg:gap-8 lg:p-6'}>
      <div className={'space-y-1'}>
        <h1 className={'text-3xl font-bold tracking-tight'}>
          {t('settings.account.pageTitle')}
        </h1>

        <p className={'text-muted-foreground'}>
          {t('settings.account.pageDescription')}
        </p>
      </div>

      {!session ? (
        <Loader2 className={'size-6 animate-spin text-muted-foreground'} />
      ) : (
        <>
          <Card>
            <CardHeader>
              <CardTitle>{t('settings.account.signIn.title')}</CardTitle>

              <CardDescription>
                {user?.email ??
                  (user?.name || t('settings.account.signIn.noEmail'))}
              </CardDescription>
            </CardHeader>

            <CardContent className={'space-y-4'}>
              {user?.appleLinked ? (
                <p className={'flex items-center gap-2 text-sm'}>
                  <CheckCircle2 className={'size-4 text-primary'} />
                  {t('settings.account.signIn.appleLinked')}
                </p>
              ) : (
                <div className={'space-y-3'}>
                  <p className={'text-sm text-muted-foreground'}>
                    {t('settings.account.signIn.appleNotLinked')}
                  </p>

                  {session.methods?.apple ? (
                    <Button asChild>
                      <a href={appleSignInUrl('link')}>
                        {t('settings.account.signIn.linkApple')}
                      </a>
                    </Button>
                  ) : (
                    <p className={'text-sm text-muted-foreground'}>
                      {t('settings.account.signIn.appleUnavailable')}
                    </p>
                  )}
                </div>
              )}

              {session.required && (
                <Button disabled={busy} onClick={signOut} variant={'outline'}>
                  <LogOut />
                  {t('settings.account.signOut')}
                </Button>
              )}
            </CardContent>
          </Card>

          {session.required && user && (
            <Card>
              <CardHeader>
                <CardTitle>{t('settings.account.delete.title')}</CardTitle>

                <CardDescription>
                  {user.isAdmin
                    ? t('settings.account.delete.ownerBlocked')
                    : t('settings.account.delete.description')}
                </CardDescription>
              </CardHeader>

              <CardContent>
                <Button
                  disabled={busy || user.isAdmin}
                  onClick={() => setConfirmOpen(true)}
                  variant={'destructive'}
                >
                  <Trash2 />
                  {t('settings.account.delete.button')}
                </Button>
              </CardContent>
            </Card>
          )}
        </>
      )}

      <Dialog onOpenChange={setConfirmOpen} open={confirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {t('settings.account.delete.confirmTitle')}
            </DialogTitle>

            <DialogDescription>
              {t('settings.account.delete.confirmDescription')}
            </DialogDescription>
          </DialogHeader>

          <DialogFooter>
            <Button onClick={() => setConfirmOpen(false)} variant={'outline'}>
              {t('common.cancel')}
            </Button>

            <Button
              disabled={busy}
              onClick={removeAccount}
              variant={'destructive'}
            >
              {busy ? <Loader2 className={'animate-spin'} /> : <Trash2 />}
              {t('settings.account.delete.confirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
};
