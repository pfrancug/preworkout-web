import { type ReactNode, useEffect } from 'react';
import { Link } from 'react-router-dom';

import { type LegalLang } from './legal';

export const LegalLayout = ({
  title,
  lang,
  onLang,
  children,
}: {
  title: string;
  lang: LegalLang;
  onLang: (lang: LegalLang) => void;
  children: ReactNode;
}) => {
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
    html.lang = lang;

    return () => {
      html.style.overflow = prev.html;
      body.style.overflow = prev.body;
      if (root) {
        root.style.overflow = prev.root;
      }
      document.title = 'PreWorkout';
      html.lang = 'en';
    };
  }, [title, lang]);

  return (
    <div className={'min-h-dvh bg-background text-foreground'}>
      <header className={'border-b border-border/60 px-4 py-4 sm:px-6'}>
        <div
          className={
            'mx-auto flex max-w-2xl items-center justify-between gap-3'
          }
        >
          <Link className={'text-lg font-semibold tracking-tight'} to={'/'}>
            {'PreWorkout\r'}
          </Link>
          <nav className={'flex items-center gap-3 text-sm'}>
            <Link
              className={'text-muted-foreground hover:text-foreground'}
              to={'/privacy'}
            >
              {lang === 'pl' ? 'Prywatność' : 'Privacy'}
            </Link>
            <Link
              className={'text-muted-foreground hover:text-foreground'}
              to={'/support'}
            >
              {lang === 'pl' ? 'Wsparcie' : 'Support'}
            </Link>
            <span aria-hidden={'true'} className={'text-muted-foreground'}>
              {'·\r'}
            </span>
            <button
              onClick={() => onLang('pl')}
              type={'button'}
              className={
                lang === 'pl'
                  ? 'font-semibold'
                  : 'text-muted-foreground hover:text-foreground'
              }
            >
              {'PL\r'}
            </button>
            <button
              onClick={() => onLang('en')}
              type={'button'}
              className={
                lang === 'en'
                  ? 'font-semibold'
                  : 'text-muted-foreground hover:text-foreground'
              }
            >
              {'EN\r'}
            </button>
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
