import { Link } from 'react-router-dom';

import { LEGAL_CONTACT_EMAIL, useLegalLang } from './legal';
import { LegalLayout, LegalSection } from './LegalLayout';

export const SupportPage = () => {
  const [lang, setLang] = useLegalLang();
  const mailto = `mailto:${LEGAL_CONTACT_EMAIL}`;

  return (
    <LegalLayout
      lang={lang}
      onLang={setLang}
      title={lang === 'pl' ? 'Wsparcie' : 'Support'}
    >
      {lang === 'pl' ? (
        <>
          <h1
            className={'text-3xl font-semibold tracking-tight text-foreground'}
          >
            {'Wsparcie'}
          </h1>
          <p>
            {'Potrzebujesz pomocy z PreWorkout? Napisz na'}{' '}
            <a
              className={'text-foreground underline underline-offset-4'}
              href={mailto}
            >
              {LEGAL_CONTACT_EMAIL}
            </a>
            {'. Odpowiadamy zwykle w ciągu kilku dni.\r'}
          </p>
          <LegalSection title={'Konto i logowanie'}>
            <p>
              {
                'Aplikacja loguje wyłącznie przez Sign in with Apple. Jeśli nie możesz się\r'
              }
              {
                'zalogować, sprawdź, czy używasz tego samego Apple ID, a potem daj nam znać.\r'
              }
            </p>
          </LegalSection>
          <LegalSection title={'Usunięcie konta'}>
            <p>
              {
                'Konto usuniesz w aplikacji: Profil → Ustawienia → Usuń konto. Możesz też\r'
              }
              {'poprosić o to mailowo. Szczegóły znajdziesz w'}{' '}
              <Link to={'/privacy'}>{'polityce prywatności'}</Link>
              {'.\r'}
            </p>
          </LegalSection>
        </>
      ) : (
        <>
          <h1
            className={'text-3xl font-semibold tracking-tight text-foreground'}
          >
            {'Support'}
          </h1>
          <p>
            {'Need help with PreWorkout? Write to'}{' '}
            <a
              className={'text-foreground underline underline-offset-4'}
              href={mailto}
            >
              {LEGAL_CONTACT_EMAIL}
            </a>
            {'. We usually reply within a few days.\r'}
          </p>
          <LegalSection title={'Account and sign-in'}>
            <p>
              {
                'The app signs in only with Sign in with Apple. If you cannot sign in, check\r'
              }
              {'that you are using the same Apple ID, then let us know.\r'}
            </p>
          </LegalSection>
          <LegalSection title={'Deleting your account'}>
            <p>
              {
                'You can delete your account in the app: Profile → Settings → Delete account.\r'
              }
              {'You can also ask us by email. Details are in the'}{' '}
              <Link to={'/privacy'}>{'privacy policy'}</Link>
              {'.\r'}
            </p>
          </LegalSection>
        </>
      )}
    </LegalLayout>
  );
};
