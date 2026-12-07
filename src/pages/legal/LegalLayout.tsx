import { Button } from '@components/ui/button';
import { type ReactNode, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

export const LegalLayout = ({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) => {
  const { t, i18n } = useTranslation();
  const lang = i18n.language.startsWith('pl') ? 'pl' : 'en';

  // The document language always follows the app i18n language, including
  // after leaving the legal pages (no restore to a stale pre-mount value).
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const root = document.getElementById('root');
    const prev = {
      html: html.style.overflow,
      body: body.style.overflow,
      root: root?.style.overflow ?? '',
    };
    html.style.overflow = 'auto';
    body.style.overflow = 'auto';
    if (root) {
      root.style.overflow = 'auto';
    }
    document.title = `${title} · PreWorkout`;

    return () => {
      html.style.overflow = prev.html;
      body.style.overflow = prev.body;
      if (root) {
        root.style.overflow = prev.root;
      }
      document.title = 'PreWorkout';
    };
  }, [title]);

  const changeLang = (next: 'pl' | 'en') => {
    i18n.changeLanguage(next);
    localStorage.setItem('i18nextLng', next);
  };

  return (
    <div className={'min-h-dvh bg-background text-foreground'}>
      <header className={'border-b border-border/60 px-4 py-4 sm:px-6'}>
        <div
          className={
            'mx-auto flex max-w-2xl items-center justify-between gap-3'
          }
        >
          <Link
            to={'/'}
            className={
              'rounded-sm text-lg font-semibold tracking-tight outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
            }
          >
            {'PreWorkout'}
          </Link>
          <nav className={'flex items-center gap-1 text-sm'}>
            <Link
              to={'/privacy'}
              className={
                'rounded-sm text-muted-foreground outline-none hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
              }
            >
              {t('legal.nav.privacy')}
            </Link>
            <Link
              to={'/support'}
              className={
                'rounded-sm text-muted-foreground outline-none hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
              }
            >
              {t('legal.nav.support')}
            </Link>
            <span aria-hidden={'true'} className={'text-muted-foreground'}>
              {'·'}
            </span>
            <Button
              aria-label={t('legal.nav.polish')}
              aria-pressed={lang === 'pl'}
              className={lang === 'pl' ? 'font-semibold' : undefined}
              onClick={() => changeLang('pl')}
              size={'sm'}
              type={'button'}
              variant={'ghost'}
            >
              {'PL'}
            </Button>
            <Button
              aria-label={t('legal.nav.english')}
              aria-pressed={lang === 'en'}
              className={lang === 'en' ? 'font-semibold' : undefined}
              onClick={() => changeLang('en')}
              size={'sm'}
              type={'button'}
              variant={'ghost'}
            >
              {'EN'}
            </Button>
          </nav>
        </div>
      </header>
      <main className={'mx-auto max-w-2xl px-4 py-10 sm:px-6'}>
        <article className={'space-y-6 text-[15px] leading-7'}>
          {children}
        </article>
      </main>
    </div>
  );
};

export const LegalSection = ({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) => (
  <section className={'space-y-2'}>
    <h2 className={'text-lg font-semibold tracking-tight'}>{title}</h2>
    <div
      className={
        'space-y-3 text-muted-foreground [&_a]:text-foreground [&_a]:underline [&_a]:underline-offset-4'
      }
    >
      {children}
    </div>
  </section>
);
