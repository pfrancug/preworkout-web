# TODO — przepisanie na single-user / local-first (SQLite)

Plan na podstawie kodu, `docs/FEATURES.md`, `readme.md`, `docs/setup.md` oraz listy właściciela (Piotr, `piotr.francug@gmail.com`).

**Zasada:** najpierw backup / eksport, potem usuwanie funkcji multi-user i Firebase, na końcu migracja do lokalnego SQLite i dopasowanie admina / „osób” (klientów).

Ta gałąź (`cursor/feat-single-user-sqlite-bb66`) zawiera tylko dokumentację i ten plik — **bez** zmian w kodzie aplikacji i **bez** uruchamiania skryptów na żywej bazie.

---

## 0. Przygotowanie

### 0.1 Gałąź rewrite

- [x] Utworzono gałąź feature od `main`: `cursor/feat-single-user-sqlite-bb66` (ten PR planistyczny).
- [ ] Kolejne PR-y implementacyjne: osobne gałęzie według poniższych grup (albo kontynuacja z tej bazy po merge planu).

### 0.2 Ignorowanie lokalnego eksportu

- [ ] Dodać do `.gitignore` katalog/plik eksportu, np. `private-export/` albo `data-export/` (obecnie gitignore ma już `secrets/`, ale nie ma ścieżki na dump użytkownika).

---

## 1. Backup i skrypty na Firebase (przed zmianami w aplikacji)

> **Uwaga:** skrypty poniżej dopiero zaplanować / napisać; **nie uruchamiać** na produkcji w tym PR. Wymagają `FIREBASE_SERVICE_ACCOUNT` / `secrets/google-credentials.json` (jak w `docs/setup.md`).

### 1.1 Eksport danych Piotra

**Co → co:** dane RTDB użytkownika `piotr.francug@gmail.com` → lokalny JSON/katalog (gitignored).

- [ ] Skrypt (np. `scripts/export-owner-data.ts`) z Firebase Admin:
  - znaleźć UID po emailu w Auth (`admin.auth().getUserByEmail`);
  - zrzucić poddrzewo `users/{uid}` (settings, preferences, sharingPreferences, data, calendarEntries, calendarNotes, activityCategories, messages, limits, trainerId, trainerConnectionId);
  - dodać `userDirectory/{uid}` (w tym opcjonalnie `messageSends` jeśli potrzebne do analizy);
  - jeśli Piotr jest trenerem / ma połączenia: `trainerConnections` (query po `trainerId` / `traineeId`), powiązane `trainerInvites`, `trainingSessions/{connectionId}` — pełny backup przed usunięciem funkcji trenera.
- [ ] Zapisać do np. `private-export/piotr-francug-YYYY-MM-DD/` (gitignore).
- [ ] Wzorować się na kształcie `IAllUserData` / `loadAllUserData` w `src/firebase/user-management.ts` i `src/firebase/types.ts`, ale **nie** ograniczać się tylko do tego, jeśli backup ma obejmować też top-level trainer\*.

Pliki odniesienia: `src/firebase/user-management.ts`, `src/firebase/user-directory.ts`, `src/firebase/trainer.ts`, `src/firebase/training-sessions.ts`, `database.rules.json`.

### 1.2 Skrypt usuwania wszystkich użytkowników oprócz Piotra

**Co → co:** multi-tenant Firebase Auth + RTDB → tylko konto `piotr.francug@gmail.com`.

- [ ] Skrypt (np. `scripts/purge-other-users.ts`):
  - listować użytkowników Auth;
  - dla każdego UID ≠ Piotra: usunąć Auth user + wyczyścić RTDB (`users/{uid}`, `userDirectory/{uid}`, powiązania w `trainerConnections` / `trainerInvites` / `trainingSessions`);
  - dla Piotra: **nie** ruszać Auth; opcjonalnie tylko odciąć martwe connectiony do usuniętych UID.
- [ ] Dry-run / potwierdzenie przed delete; log listy UID/email.
- [ ] Nie mylić z istniejącym `deleteAllUserData` (`user-management.ts`) — to anonimizuje pojedyncze konto z klienta, nie czyści całej bazy.

Pliki odniesienia: `scripts/set-admin.ts`, `scripts/set-trainer.ts` (wzorzec Admin SDK), `src/firebase/user-management.ts`.

---

## 2. Usunięcie trainer ↔ trainee i całej sekcji trenera

**Co → co:** model powiązań trener–podopieczny, sesje, udostępnianie, role `trainer` → brak; aplikacja bez nawigacji i kodu trainer\*.

### 2.1 Routing, UI, nawigacja

- [ ] Usunąć / przekierować trasy w `src/AppRoutes.tsx`: `/trainer/*`, `/invite`, legacy `/settings/trainer`, `/trainer/connect`.
- [ ] Usunąć strony: `src/pages/trainer/*` (`TrainerConnectPage`, `TrainerConnectedPage`, `TrainerInvitesPage`, `TrainerSessionsPage`, `TrainerSharingPage`, `TraineeViewPage`, `types.ts` + testy).
- [ ] Usunąć `src/components/TrainerRoute.tsx`, `src/components/TrainingSessions.tsx`.
- [ ] Wyczyścić `AppSidebar.tsx` (`traineesItems`, `connectionItems`, sekcja connection / `hideConnectionSection`).
- [ ] Wyczyścić title map w `AuthenticatedLayout.tsx` (klucze `/trainer/...`).
- [ ] Usunąć preferencję `hideConnectionSection` z `SettingsContext` / `SettingsProvider` / `PreferencesSettingsPage` (+ reguły i testy).
- [ ] Usunąć `sharingPreferences` z kontekstu ustawień, `settings.ts`, UI sharowania, reguł RTDB.

### 2.2 Warstwa danych i typy

- [ ] Usunąć `src/firebase/trainer.ts`, `src/firebase/training-sessions.ts` (+ testy).
- [ ] Wyczyścić barrel `src/firebase/database.ts`.
- [ ] Usunąć typy trainer z `src/types/types.ts` (`ITrainerConnection`, `ITrainingSession`, …) oraz użycia w kalendarzu (`FCEventType` / `trainingSession`, `calendarEventHelpers`, `FullCalendarView`, `DayView`, itd.).
- [ ] Usunąć z `user-management.ts` logikę connection cleanup / trainerId.
- [ ] Usunąć kolekcje RTDB (po backupie): `trainerConnections`, `trainerInvites`, `trainingSessions`; pola `users/*/trainerId`, `trainerConnectionId`, `sharingPreferences`.
- [ ] Uprościć `database.rules.json` (całe bloki trainer\* + reguły sharowania dla trenera).

### 2.3 Role / API / skrypty trainer

- [ ] Usunąć claim `trainer` z `AuthProvider` / `AuthContext` (`isTrainer`).
- [ ] Usunąć `api/admin/set-trainer.ts` (+ test).
- [ ] Usunąć `scripts/set-trainer.ts`.
- [ ] Usunąć z admina przełącznik trenera: `AdminPage`, `AdminUserRow`, `setTrainerFlagInDirectory` / `getTrainerFlagFromDirectory` w `user-directory.ts`.
- [ ] Usunąć e2e: `e2e/trainer-flows.spec.ts`, `e2e/trainee-flows.spec.ts`, `e2e/sharing-flows.spec.ts` (oraz seed/fixture powiązane).
- [ ] Wyczyścić i18n (PL/EN): klucze nav/trainer/sessions/sharing w `src/i18n/locales/**`.

---

## 3. Usunięcie stron: eksport/import, usuwanie konta, privacy, ToS

**Co → co:** publiczne/self-serve zarządzanie danymi i dokumenty prawne dla multi-user SaaS → brak (właściciel zarządza danymi lokalnie).

- [ ] Usunąć trasę i stronę `/settings/data` → `DataSettingsPage.tsx`; pozycję z `AppSidebar` / title map.
- [ ] Usunąć lub pozostawić tylko do skryptów migracyjnych helpery: `importAllUserData`, `loadAllUserData`, `validateImportData` (`src/lib/validate-import*`) — decyzja po migracji SQLite.
- [ ] Usunąć flow delete account z `auth.ts` (`reauthenticate`, `deleteAccount`) i UI usuwania.
- [ ] Usunąć `/privacy`, `/terms` — `PrivacyPage`, `TermsPage` (+ testy); linki z `LoginPage` i ewentualnie data settings.
- [ ] Usunąć i18n `legal.json` (en/pl) oraz klucze `settings.dataAccount.*`.
- [ ] Usunąć e2e `e2e/account-deletion.spec.ts`.

---

## 4. Usunięcie multi-user, Firebase Auth i połączenia z Firebase

**Co → co:** konta Google + RTDB w chmurze + custom claims → jedna osoba zarządzająca (profil Piotra) + lokalna baza „osób/klientów” bez kont użytkowników.

### 4.1 Auth / login

- [ ] Usunąć `LoginPage` jako bramkę Google albo zastąpić prostym wejściem lokalnym (patrz „Do rozważenia”).
- [ ] Usunąć / przepisać `src/firebase/auth.ts`, `src/firebase/config.ts`, `src/firebase/db.ts`.
- [ ] Przepisanie `AuthProvider` / `AuthContext`: bez Firebase `User`, bez claims `admin`/`trainer` (admin = właściciel aplikacji).
- [ ] Usunąć zależność od `updateUserDirectory` przy logowaniu.

### 4.2 Warstwa Firebase client

- [ ] Zastąpić wszystkie importy `@firebase-config/*` warstwą SQLite / lokalnym API.
- [ ] Usunąć katalog `src/firebase/` (po migracji odpowiedzialności).
- [ ] Usunąć `database.rules.json`, `firebase.json`, `.firebaserc`.
- [ ] Usunąć skrypty npm: `firebase:deploy:rules`, `firebase:emulators`; `.env.test` pod emulatory; `VITE_USE_EMULATORS`.
- [ ] Usunąć `scripts/set-admin.ts` (claims Firebase).
- [ ] Usunąć zależności: `firebase`, `firebase-admin` (oraz `jose`, jeśli nie będzie innego JWT).
- [ ] Wyczyścić env: wszystkie `VITE_FIREBASE_*`, `FIREBASE_SERVICE_ACCOUNT`; dokumentacja w `.env.example`, `docs/setup.md`, `.github/instructions/firebase.instructions.md`.

### 4.3 API auth

- [ ] `api/lib/verify-token.ts`, `api/lib/auth.ts` — odejście od weryfikacji Firebase ID token; nowy model dostępu do `/api/ai/grok` (lokalny sekret, brak auth, lub proste hasło — decyzja w „Do rozważenia”).

---

## 5. Migracja bazy: Firebase RTDB → lokalny SQLite

**Co → co:** drzewo `users/{uid}/…` + directory → schemat SQLite; właściciel (profil) + tabela „osób/klientów” tworzonych ręcznie.

### 5.1 Model docelowy (roboczy)

- [ ] **Profil właściciela** (były `users/{piotrUid}/settings` + preferences) — „główna osoba korzystająca z aplikacji” (bez kont innych użytkowników).
- [ ] **People / clients** — rekordy tworzone przez właściciela w DB (nie Firebase Auth): dane jak dawne `settings` + własne `data` (dziennik), `calendarEntries`, `calendarNotes`, `activityCategories`, ewentualnie notatki właściciela.
- [ ] **AI messages** — historia czatu tylko właściciela (dawniej `users/{uid}/messages`).
- [ ] Bez: `userDirectory`, `limits`, `messageSends`, trainer\*, sharing.

### 5.2 Implementacja

- [ ] Wybrać runtime SQLite (better-sqlite3 / libsql / sql.js — zależnie od deploy; patrz „Do rozważenia”).
- [ ] Schemat + migracje SQL (osobno od starych `migrations/*.ts` pod Firebase — te można zarchiwizować/usunąć).
- [ ] Skrypt importu: `private-export/…` JSON → SQLite (mapowanie `IAllUserData` / diary `IRowData` → tabele).
- [ ] Warstwa dostępu zamiast `src/firebase/diary.ts`, `calendar.ts`, `settings.ts`, `activity-categories.ts`, `messages.ts` — nowe moduły lub API lokalne.
- [ ] `DataContext` / `SettingsProvider` czytać z SQLite zamiast RTDB subscriptions (`onValue`).

### 5.3 Deploy / miejsce pliku DB

- [ ] Ustalić, czy aplikacja ma pozostać na Vercel (serverless **nie** trzyma trwałego dysku) — konieczne lokalne uruchomienie, inny hosting, albo zdalny SQLite (Turso itd.). Zapisać decyzję przed implementacją.

---

## 6. Profil właściciela + admin jako zarządzanie „osobami”

**Co → co:**

| Było | Ma być |
| --- | --- |
| Profil = dane zalogowanego konta Google | Profil = właściciel / managing person (dane Piotra z eksportu) |
| `/admin` = lista kont Auth + limity AI + flaga trenera | `/admin` = CRUD osób/klientów w lokalnej DB (bez kont) |
| Użytkownicy sami zakładają konta | Tylko właściciel tworzy „users” (people) w DB i uzupełnia ich dane |

- [ ] Przepisanie `AdminPage`, `AdminUserRow`, `AdminAnalyticsCard`, `src/pages/admin/types.ts` — bez `subscribeToUserDirectory`, limit modes, usage stats, set-trainer.
- [ ] Usunąć `src/firebase/admin.ts`, `message-limits.ts` (po wyłączeniu limitów).
- [ ] UI tworzenia/edycji osoby + podgląd/edycja jej dziennika/kalendarza (część zachowań z dawnego `TraineeViewPage`, ale bez linkowania kont).
- [ ] `ProfileSettingsPage` zostaje dla właściciela.

---

## 7. AI chat — tylko zarządzający, bez limitów

**Co → co:** czat z limitami dziennymi / trybami admina → czat wyłącznie dla właściciela, bez zliczania i bez 429 „Daily message limit”.

- [ ] Usunąć `api/lib/check-message-limit.ts` (+ test) i wywołanie z `api/ai/grok.ts`.
- [ ] Usunąć client: `loadChatLimitStatus`, UI remaining/disabled w `Chat` / `ChatPage`.
- [ ] Usunąć `users/*/limits`, `userDirectory/*/messageSends`, panel limitów w adminie.
- [ ] Zostawić streaming Grok + tool `api/ai/tools.ts`; historia w SQLite zamiast `messages.ts`.
- [ ] Env: zachować `XAI_API_KEY` (w kodzie jest tylko Grok, nie Gemini).

---

## 8. Wyłączenie testów (na teraz)

**Co → co:** zielone CI/local validate z Vitest/Playwright → testy wyłączone, żeby nie blokować rewrite.

- [ ] `package.json`: `test` / `test:e2e` / `validate` — no-op albo usunąć test z `validate` (zostawić typecheck/lint według uznania).
- [ ] Husky: `.husky/pre-commit` dziś uruchamia lint-staged + **typecheck** (nie testy). Ewentualnie odchudzić, jeśli typecheck będzie padał na pół-migracji.
- [ ] `.lintstagedrc.json` — bez testów (już tylko eslint/prettier).
- [ ] E2E i reguły DB (`tests/database-rules.test.ts`) i tak odpadną z Firebase — nie naprawiać teraz.
- [ ] Później: nowy zestaw testów pod SQLite (poza zakresem „na teraz”).

---

## 9. Porządki docs / readme (po implementacji)

- [ ] Zaktualizować `readme.md` (bez Personal Trainer, Firebase Auth, admin user accounts).
- [ ] Zaktualizować `docs/FEATURES.md` i `docs/setup.md` pod local-first.
- [ ] Oznaczyć / zamknąć `docs/TODO-capacitor-mobile.md` (plan oparty o Google Sign-In + Firebase — nieaktualny bez decyzji o auth/mobile).
- [ ] Przejrzeć `.github/instructions/*` i prompts Copilot.

---

## Kolejność sensowna (checklist wykonania)

1. Gitignore + skrypt eksportu Piotra → lokalny dump.
2. Skrypt purge innych użytkowników Auth/RTDB (po weryfikacji dumpa).
3. (Opcjonalnie) wyciecie trainer/sharing/legal/data pages jeszcze na Firebase — albo od razu przy przełączaniu storage.
4. Projekt schematu SQLite + import z dumpa.
5. Podmiana data layer + usunięcie Firebase.
6. Admin = people CRUD; AI bez limitów; wyłączenie testów.
7. Cleanup deps, env, docs.

---

## Do rozważenia

Rzeczy spoza listy właściciela, które wynikają ze skanu kodu i warto świadomie zdecydować:

1. **Auth po wycięciu Firebase** — dziś cała aplikacja stoi za Google Sign-In (`LoginPage`, `AuthProvider`). Single-user lokalnie: brak logowania, PIN/hasło lokalne, czy nadal OAuth do jednego konta? Od tego zależy też ochrona `POST /api/ai/grok` (obecnie Bearer Firebase JWT w `verify-token.ts` / `api/lib/auth.ts`).

2. **Gdzie ma żyć plik SQLite** — deploy jest na **Vercel serverless** (`vercel.json`, `api/`). Funkcje nie mają trwałego lokalnego FS. Local-first SQLite = raczej uruchomienie lokalne (Vite + lokalne API), desktop (Tauri/Electron), albo hostowany SQLite (np. Turso/libSQL). Bez tej decyzji migracja „na Vercel jak dziś” się wyłoży.

3. **Sekrety / env do usunięcia** — `.env.example`: wszystkie `VITE_FIREBASE_*`, `FIREBASE_SERVICE_ACCOUNT`; lokalnie `secrets/google-credentials.json`. Zostaje przynajmniej `XAI_API_KEY`. Wyrzucić też wzmianki w `docs/setup.md`.

4. **Artefakty Firebase** — `database.rules.json`, `firebase.json`, `.firebaserc` (projekt `pre-workout-41590`), skrypty emulatorów, `.env.test`, `tests/database-rules.test.ts`, instrukcje `.github/instructions/firebase.instructions.md` / `migrations.instructions.md`.

5. **Stare migracje RTDB** — `migrations/001-energy-drinks.ts` … `006-remove-trainer-calendar.ts` są jednorazowymi skryptami chmurowymi; po SQLite zbędne (nie mylić z nowymi migracjami SQL).

6. **Historia AI** — dziś w `users/{uid}/messages` (`messages.ts`), subskrypcja realtime. Zaplanować tabelę SQLite + czy czyścić przy eksporcie/importcie; limity (`messageSends`, `limits`) można nie migrować.

7. **Admin analytics** — `AdminAnalyticsCard` / `getUserUsageStats` oparte o `messageSends` — do usunięcia razem z quota; nie przenosić 1:1 do panelu osób.

8. **i18n** — duże paczki stringów trainer/admin-limits/legal/dataAccount (en+pl). Po wycięciu UI usunąć martwe klucze, żeby nie utrzymywać dwóch języków „pod trenera”.

9. **Zależności do wycięcia** — `firebase`, `firebase-admin`, prawdopodobnie `jose` (tylko weryfikacja tokenów Firebase w Edge). Ewentualnie narzędzia e2e pod Auth emulator.

10. **Husky / validate** — pre-commit = lint-staged + `typecheck` (bez testów). `npm run validate` nadal odpala unit testy — przy „disable tests” trzeba to rozłączyć, inaczej lokalny workflow będzie mylący.

11. **CI GitHub** — w `.github/` **nie ma** workflow YAML (tylko Copilot). „Wyłączenie testów w CI” praktycznie = skrypty npm + ewentualnie przyszłe pipeline’y; nie ma co wyłączać w Actions dziś.

12. **Capacitor** — `docs/TODO-capacitor-mobile.md` zakłada Google Auth / Firebase; przy local SQLite cały plan mobile trzeba albo anulować, albo przeprojektować (sync pliku DB, brak OAuth).

13. **PWA / `IOSInstallPrompt`** — zostaje sensowne przy webowej apce; przy czysto lokalnym toolu może być zbędne.

14. **Kalendarz vs sesje treningowe** — eventy typu `trainingSession` są wplecione w FullCalendar (`calendarEventHelpers`, typy `FCEventType`). Po usunięciu trenera trzeba wyczyścić nie tylko strony `/trainer`, ale też gałęzie UI kalendarza.

15. **Eksport Piotra a trainer data** — `loadAllUserData` (UI settings/data) **nie** eksportuje `trainerConnections` / `trainingSessions`. Skrypt backupu przed purge musi iść szerszym zakresem Admin SDK, inaczej historia sesji zginie.

16. **Model „osób” vs dawny trainee view** — właściciel ma dodawać ludzi i ich dane. Czy dziennik/kalendarz osoby edytuje się w tych samych ekranach co profil właściciela (przełącznik kontekstu), czy tylko z `/admin`? Warto ustalić UX przed przepisaniem `DataContext`.

17. **Gemini** — w opisie produktu bywa Grok/Gemini; w repo jest wyłącznie `api/ai/grok.ts` + `@ai-sdk/xai`. Nie planować usuwania Gemini w kodzie (go nie ma); ewentualnie świadomie dodać później.

18. **Realtime subscriptions** — duża część UX (`onValue` w diary/calendar/messages/directory) zakłada RTDB. SQLite zwykle = request/response lub własne powiadomienia; trzeba przepisać providery, nie tylko „podmienić backend”.

19. **GDPR delete / anonymize** — logika w `deleteAllUserData` traci sens bez multi-user i bez retencji `messageSends`; nie portować 1:1.

20. **Uprawnienia admin claim** — dziś `/admin` wymaga `token.claims.admin`. Po single-user albo każdy start apki = właściciel, albo lokalny flag — `scripts/set-admin.ts` i claimy do wyrzucenia.
