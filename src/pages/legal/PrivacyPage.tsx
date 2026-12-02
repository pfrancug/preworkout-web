import { LEGAL_CONTACT_EMAIL, useLegalLang } from './legal';
import { LegalLayout, LegalSection } from './LegalLayout';

export const PrivacyPage = () => {
  const [lang, setLang] = useLegalLang();
  const mailto = `mailto:${LEGAL_CONTACT_EMAIL}`;

  return (
    <LegalLayout
      lang={lang}
      onLang={setLang}
      title={lang === 'pl' ? 'Polityka prywatności' : 'Privacy Policy'}
    >
      {lang === 'pl' ? (
        <>
          <h1
            className={'text-3xl font-semibold tracking-tight text-foreground'}
          >
            {'Polityka prywatności\r'}
          </h1>
          <p className={'text-sm text-muted-foreground'}>
            {'Obowiązuje od 26 listopada 2026 r.'}
          </p>
          <p>
            {
              'Ta polityka opisuje, jak PreWorkout (aplikacja internetowa i aplikacja na\r'
            }
            {'iPhone’a pod adresem'}{' '}
            <a href={'https://preworkout.fit'}>{'preworkout.fit'}</a>
            {') przetwarza Twoje dane.\r'}
            {
              'Administratorem jest Piotr Francug. Jeśli masz pytania, napisz na'
            }{' '}
            <a href={mailto}>{LEGAL_CONTACT_EMAIL}</a>
            {'.\r'}
          </p>

          <LegalSection title={'Logowanie przez Apple'}>
            <p>
              {
                'Do konta logujesz się wyłącznie przez Sign in with Apple. Otrzymujemy od\r'
              }
              {
                'Apple identyfikator Twojego Apple ID oraz — jeśli je udostępnisz przy\r'
              }
              {
                'pierwszym logowaniu — imię i nazwisko oraz adres e-mail (albo ukryty adres\r'
              }
              {
                'przekazywany przez Apple). Nie korzystamy z logowania hasłem.\r'
              }
            </p>
          </LegalSection>

          <LegalSection title={'Jakie dane przechowujemy'}>
            <p>
              {
                'Na Twoim koncie zapisujemy dane potrzebne do działania dziennika treningowego\r'
              }
              {
                'i kalkulatora: profil (imię, opcjonalne nazwisko, wiek, wzrost, płeć, poziom\r'
              }
              {
                'aktywności, waga), treningi i ćwiczenia, cele żywieniowe, wpisy dziennika\r'
              }
              {
                '(w tym waga i ewentualne posiłki) oraz ustawienia aplikacji. Dane są\r'
              }
              {'powiązane z Twoim kontem i wybranym profilem.\r'}
            </p>
          </LegalSection>

          <LegalSection title={'Gdzie są przechowywane'}>
            <p>
              {
                'Dane konta przechowujemy w bazie Turso (libSQL), z której korzysta serwer\r'
              }
              {
                'aplikacji. Aplikacja jest hostowana na platformie Vercel. Dostawcy ci\r'
              }
              {
                'przetwarzają dane wyłącznie w zakresie niezbędnym do hostingu i\r'
              }
              {'przechowywania, na nasze zlecenie.\r'}
            </p>
          </LegalSection>

          <LegalSection title={'Apple Health i waga'}>
            <p>
              {
                'W aplikacji na iPhone’a możesz zezwolić na odczyt i zapis wagi w Apple\r'
              }
              {
                'Health (HealthKit). Jeśli wyrazisz zgodę, importujemy wcześniejsze pomiary\r'
              }
              {
                'wagi i na bieżąco synchronizujemy je w obie strony między PreWorkout a\r'
              }
              {
                'aplikacją Health. Dane z Health wykorzystujemy wyłącznie do pokazywania i\r'
              }
              {
                'zapisywania Twojej wagi w aplikacji. Nie udostępniamy danych z Health\r'
              }
              {
                'podmiotom trzecim, nie wykorzystujemy ich do reklamy ani marketingu i nie\r'
              }
              {
                'sprzedajemy ich. Dostęp możesz w każdej chwili wyłączyć w ustawieniach\r'
              }
              {
                'iOS (Zdrowie / Health). Wersja przeglądarkowa nie łączy się z Health.\r'
              }
            </p>
          </LegalSection>

          <LegalSection title={'Czego nie robimy'}>
            <p>
              {
                'Nie sprzedajemy Twoich danych. Nie używamy ich do reklam. Nie śledzimy\r'
              }
              {
                'Cię w innych aplikacjach ani na innych stronach w celach marketingowych.\r'
              }
            </p>
          </LegalSection>

          <LegalSection title={'Aplikacje AI (MCP)'}>
            <p>
              {
                'Opcjonalnie możesz połączyć zewnętrzną aplikację AI (np. Claude, ChatGPT, Cursor) przez MCP. Dostaje ona tylko dostęp do odczytu danych Twojego konta, na który sam się zgodzisz, i możesz go w każdej chwili odwołać w Ustawieniach → MCP. Dane odczytane przez taką aplikację przetwarza jej dostawca na własnych zasadach.'
              }
            </p>
          </LegalSection>

          <LegalSection title={'Usuwanie konta'}>
            <p>
              {
                'Konto i wszystkie powiązane dane możesz usunąć w aplikacji (Profil →\r'
              }
              {'Ustawienia → Usuń konto) albo pisząc na'}{' '}
              <a href={mailto}>{LEGAL_CONTACT_EMAIL}</a>
              {'. Usunięcie jest trwałe i obejmuje\r'}
              {
                'profile, treningi, wpisy dziennika i własne ćwiczenia. Przy usuwaniu konta\r'
              }
              {
                'unieważniamy też token logowania Apple, jeśli jest dostępny. Konto\r'
              }
              {
                'właściciela serwisu, które zawiera dane administracyjne, nie może zostać\r'
              }
              {'usunięte z poziomu aplikacji.\r'}
            </p>
          </LegalSection>

          <LegalSection title={'Twoje prawa'}>
            <p>
              {
                'Możesz poprosić o dostęp do swoich danych, ich sprostowanie albo usunięcie.\r'
              }
              {'Wystarczy wiadomość na '}
              <a href={mailto}>{LEGAL_CONTACT_EMAIL}</a>
              {'.\r'}
            </p>
          </LegalSection>

          <LegalSection title={'Zmiany tej polityki'}>
            <p>
              {
                'Jeśli coś istotnego się zmieni, zaktualizujemy tę stronę i datę obowiązywania.\r'
              }
              {'Aktualna wersja jest zawsze pod adresem'}{' '}
              <a href={'https://preworkout.fit/privacy'}>
                {'preworkout.fit/privacy'}
              </a>
              {'.\r'}
            </p>
          </LegalSection>
        </>
      ) : (
        <>
          <h1
            className={'text-3xl font-semibold tracking-tight text-foreground'}
          >
            {'Privacy Policy\r'}
          </h1>
          <p className={'text-sm text-muted-foreground'}>
            {'Effective 26 November 2026.'}
          </p>
          <p>
            {
              'This policy explains how PreWorkout (the website and the iPhone app at'
            }{' '}
            <a href={'https://preworkout.fit'}>{'preworkout.fit'}</a>
            {') handles your data.\r'}
            {
              'The controller is Piotr Francug. If you have questions, write to'
            }{' '}
            <a href={mailto}>{LEGAL_CONTACT_EMAIL}</a>
            {'.\r'}
          </p>

          <LegalSection title={'Sign in with Apple'}>
            <p>
              {
                'You sign in only with Sign in with Apple. We receive an Apple ID identifier\r'
              }
              {
                'from Apple and, if you share them on first sign-in, your name and email\r'
              }
              {
                'address (or a Hide My Email address provided by Apple). There is no password\r'
              }
              {'sign-in.\r'}
            </p>
          </LegalSection>

          <LegalSection title={'The data we store'}>
            <p>
              {
                'We store the data needed to run the training log and calculator: your\r'
              }
              {
                'profile (first name, optional last name, age, height, sex, activity level,\r'
              }
              {
                'weight), workouts and exercises, nutrition goals, diary entries (including\r'
              }
              {
                'weight and any meals you log), and app settings. The data is tied to your\r'
              }
              {'account and the profile you select.\r'}
            </p>
          </LegalSection>

          <LegalSection title={'Where it is stored'}>
            <p>
              {
                'Account data is stored in a Turso (libSQL) database used by the app\r'
              }
              {
                'server. The app is hosted on Vercel. These providers process data only as\r'
              }
              {'needed to host and store the service, on our behalf.\r'}
            </p>
          </LegalSection>

          <LegalSection title={'Apple Health and body weight'}>
            <p>
              {
                'On iPhone you can allow PreWorkout to read and write body weight in Apple\r'
              }
              {
                'Health (HealthKit). If you grant access, we import past weight samples and\r'
              }
              {
                'keep weight in sync both ways between PreWorkout and the Health app. Health\r'
              }
              {
                'data is used only to show and save your weight in the app. We do not share\r'
              }
              {
                'Health data with third parties, we do not use it for advertising or\r'
              }
              {
                'marketing, and we do not sell it. You can revoke access at any time in iOS\r'
              }
              {'Settings (Health). The website does not connect to Health.\r'}
            </p>
          </LegalSection>

          <LegalSection title={'What we do not do'}>
            <p>
              {
                'We do not sell your data. We do not use it for ads. We do not track you\r'
              }
              {'across other apps or websites for marketing.\r'}
            </p>
          </LegalSection>

          <LegalSection title={'AI apps (MCP)'}>
            <p>
              {
                'You can optionally connect a third-party AI app (for example Claude, ChatGPT or Cursor) over MCP. It gets only the read-only access to your account data that you grant, and you can revoke it at any time in Settings → MCP. Data read by such an app is processed by its provider under their own terms.'
              }
            </p>
          </LegalSection>

          <LegalSection title={'Deleting your account'}>
            <p>
              {
                'You can delete your account and all associated data in the app (Profile →\r'
              }
              {'Settings → Delete account) or by writing to'}{' '}
              <a href={mailto}>{LEGAL_CONTACT_EMAIL}</a>
              {'. Deletion is permanent and includes\r'}
              {
                'profiles, workouts, diary entries and custom exercises. When the account is\r'
              }
              {
                'deleted we also revoke the Apple sign-in token when one is available. The\r'
              }
              {
                'site owner account, which holds administrative data, cannot be deleted from\r'
              }
              {'the app.\r'}
            </p>
          </LegalSection>

          <LegalSection title={'Your rights'}>
            <p>
              {
                'You can ask for access to your data, to correct it, or to delete it. Email'
              }{' '}
              <a href={mailto}>{LEGAL_CONTACT_EMAIL}</a>
              {'.\r'}
            </p>
          </LegalSection>

          <LegalSection title={'Changes to this policy'}>
            <p>
              {
                'If something material changes, we will update this page and the effective\r'
              }
              {'date. The current version is always at'}{' '}
              <a href={'https://preworkout.fit/privacy'}>
                {'preworkout.fit/privacy'}
              </a>
              {'.\r'}
            </p>
          </LegalSection>
        </>
      )}
    </LegalLayout>
  );
};
