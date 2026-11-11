# TODO — przepisanie na single-user / local-first (SQLite)

> **Status (2026-11-10):** przepisanie (sekcje 0–12) zakończone — wszystkie punkty odhaczone (gałąź `feat/single-user-sqlite`). **Sekcja 13 (lokalny model AI) to nowa praca** — plan w [`docs/LOCAL-AI.md`](docs/LOCAL-AI.md).

Plan na podstawie kodu, `docs/FEATURES.md`, `readme.md`, `docs/setup.md` oraz listy właściciela (Piotr, `piotr.francug@gmail.com`), z decyzjami z przeglądu planu.

**Docelowy kształt:** aplikacja **tylko na lokalnym komputerze** (Vite + lokalny serwer API + SQLite na dysku). **Bez** auth/logowania, **bez** Vercel, **bez** Firebase, **bez** Capacitor/mobile. Właściciel = profil zarządzający; „osoby/klienci” tworzone ręcznie w DB. AI chat tylko dla właściciela, historia w SQLite, bez limitów.

**Zasada kolejności:** (1) pełny eksport Piotra → gitignored folder, (2) dopiero potem skrypt usuwania innych użytkowników, (3) usuwanie funkcji / Firebase / Vercel / auth, (4) SQLite + lokalne API, (5) admin = people, AI bez quota.

Praca idzie na **lokalnej** gałęzi `feat/single-user-sqlite` — **bez** PR-ów, **bez** push i **bez** cloud agentów; wszystkie zmiany są robione lokalnie i po prostu commitowane.

---

## 0. Przygotowanie

### 0.1 Gałąź rewrite

- [x] Utworzono lokalną gałąź feature od `main`: `feat/single-user-sqlite`.
- [x] Bez PR-ów: kolejne etapy commitowane lokalnie na tej samej gałęzi (bez push).

### 0.2 Ignorowanie lokalnego eksportu

- [x] Dodać do `.gitignore` katalog eksportu, np. `private-export/` (obecnie jest `secrets/`, ale nie ma ścieżki na dump właściciela).

---

## 1. Backup Firebase — najpierw eksport, potem purge

> ✅ Zrobione: `scripts/export-owner-data.ts` i `scripts/purge-other-users.ts` napisane i uruchomione (eksport → weryfikacja → dry-run → purge). Wymagają service account (`FIREBASE_SERVICE_ACCOUNT` / `secrets/google-credentials.json`) — tylko na czas eksportu/purge, potem do usunięcia (sekcja 4).

> **2026-11-10:** po purge, na prośbę właściciela, wyczyszczono **całą** bazę RTDB oraz **wszystkie** konta Firebase Auth (łącznie z kontem Piotra). Eksporty (pełny sprzed purge + świeży tuż przed wyczyszczeniem bazy) leżą lokalnie w `private-export/` (gitignored).

### 1.1 Pełny eksport danych Piotra (**przed** usuwaniem użytkowników)

**Co → co:** wszystko należące do `piotr.francug@gmail.com` w Firebase Auth + RTDB → lokalny raw dump (gitignored). Właściciel później sam wybierze, co zaimportować do SQLite.

- [x] Skrypt (np. `scripts/export-owner-data.ts`) na Firebase Admin SDK:
  - UID po emailu (`getUserByEmail('piotr.francug@gmail.com')`);
  - **pełny** dump wszystkiego powiązanego z tym UID, m.in.:
    - całe `users/{uid}` (settings, preferences, sharingPreferences, data, calendarEntries, calendarNotes, activityCategories, **messages** / historia AI, limits, trainerId, trainerConnectionId, …);
    - `userDirectory/{uid}` (w tym `messageSends`, `isTrainer`, PII);
    - wszystkie `trainerConnections` gdzie UID jest `trainerId` lub `traineeId`;
    - powiązane `trainerInvites`;
    - wszystkie `trainingSessions/{connectionId}` dla tych connectionów;
    - rekord Auth (metadane konta, claims) — do pliku obok dumpa RTDB;
  - nie polegać na `loadAllUserData` z UI (`user-management.ts`) — ten helper **nie** obejmuje trainer\*/sessions; eksport ma być surowym, kompletnym zrzutem Admin SDK.
- [x] Zapis do np. `private-export/piotr-francug-YYYY-MM-DD/` (gitignore), najlepiej kilka plików JSON (users, directory, connections, sessions, auth-meta) + krótki `manifest.json` (uid, email, timestamp).
- [x] Weryfikacja dumpa (niepusty, da się odczytać) **zanim** odpali się 1.2.

Pliki odniesienia: `src/firebase/*`, `database.rules.json`, wzorzec Admin w `scripts/set-admin.ts`.

### 1.2 Skrypt usuwania wszystkich użytkowników oprócz Piotra (**dopiero po 1.1**)

**Co → co:** multi-tenant Auth + RTDB → tylko konto `piotr.francug@gmail.com`.

- [x] Skrypt (np. `scripts/purge-other-users.ts`) — **hard dependency:** udany eksport z 1.1.
- [x] Listować Auth; dla UID ≠ Piotra: usunąć Auth + wyczyścić RTDB (`users/{uid}`, `userDirectory/{uid}`, connectiony / invites / sessions wskazujące na usuwanych).
- [x] Dla Piotra: nie usuwać Auth; opcjonalnie odciąć martwe connectiony do usuniętych UID.
- [x] Dry-run + potwierdzenie; log UID/email.
- [x] Nie mylić z `deleteAllUserData` (anonimizacja z klienta).

---

## 2. Usunięcie trainer ↔ trainee i całej sekcji trenera

**Co → co:** powiązania trener–podopieczny, sesje, sharing, rola `trainer` → brak.

### 2.1 Routing, UI, nawigacja

- [x] Usunąć trasy w `src/AppRoutes.tsx`: `/trainer/*`, `/invite`, legacy `/settings/trainer`, `/trainer/connect`.
- [x] Usunąć `src/pages/trainer/*` (+ testy).
- [x] Usunąć `TrainerRoute.tsx`, `TrainingSessions.tsx`.
- [x] Wyczyścić `AppSidebar.tsx` (trainees/connection / `hideConnectionSection`) i title map w `AuthenticatedLayout.tsx`.
- [x] Usunąć `hideConnectionSection` z preferences (`SettingsContext`, `PreferencesSettingsPage`, …).
- [x] Usunąć `sharingPreferences` (kontekst, `settings.ts`, UI, reguły).

### 2.2 Warstwa danych, typy, kalendarz

- [x] Usunąć `src/firebase/trainer.ts`, `training-sessions.ts` (+ testy); wyczyścić barrel `database.ts`.
- [x] Usunąć typy trainer z `src/types/types.ts` oraz eventy `trainingSession` w kalendarzu (`FCEventType`, `calendarEventHelpers`, `FullCalendarView`, `DayView`, …).
- [x] Usunąć cleanup connectionów z `user-management.ts`.
- [x] Po backupie: kolekcje `trainerConnections`, `trainerInvites`, `trainingSessions` i pola `trainerId` / `trainerConnectionId` / `sharingPreferences` nie wracają do SQLite (chyba że właściciel świadomie wybierze fragment z dumpa — domyślnie nie). _(Schemat SQLite `db/migrations/001_init.sql` nie ma tabel/kolumn trainer\*.)_

### 2.3 Role / API / skrypty / e2e / i18n

- [x] Usunąć `isTrainer` / claim `trainer` (`AuthProvider` — i tak znika z auth w sekcji 3).
- [x] Usunąć `api/admin/set-trainer.ts` (+ test), `scripts/set-trainer.ts`.
- [x] Usunąć przełącznik trenera w adminie (`AdminPage`, `AdminUserRow`, flagi w `user-directory.ts`).
- [x] Usunąć e2e: `trainer-flows`, `trainee-flows`, `sharing-flows` (+ seed).
- [x] Wyczyścić i18n PL/EN (nav/trainer/sessions/sharing).

---

## 3. Usunięcie auth / logowania (całkowicie)

**Decyzja:** lokalna apka single-user — **bez żadnego auth**.

**Co → co:** Google Sign-In + guards + claims + weryfikacja tokenów na API → brak; aplikacja otwiera się od razu jako właściciel.

- [x] Usunąć `LoginPage` i trasę `/login`; `AppRoutes` bez rozgałęzienia authenticated/unauthenticated.
- [x] Usunąć / zastąpić `AuthenticatedLayout` zwykłym layoutem (bez czekania na `user`).
- [x] Usunąć `AuthProvider`, `AuthContext`, `useAuth`, testy auth; nie zastępować PIN/OAuth. Tam, gdzie warstwa danych wciąż potrzebuje id, używamy stałej `OWNER_ID` z `src/constants/owner.ts`.
- [x] Usunąć `src/firebase/auth.ts` (`signInWithGoogle`, `logoutUser`, `reauthenticate`, `deleteAccount`, emulator helpers / `__testSignIn`).
- [x] Usunąć e2e auth: `e2e/auth-flows.spec.ts`, helpery `e2e/auth.ts`, seed kont testowych zależnych od Auth.
- [x] API: usunąć sprawdzanie Bearer Firebase JWT z `api/ai/grok.ts` (`verifyFirebaseToken`), cały `api/lib/verify-token.ts`, `api/lib/auth.ts` (+ testy). Lokalne `/api/ai/grok` **bez** auth (apliacja tylko na localhost).
- [x] Usunąć custom claims / skrypty: `scripts/set-admin.ts`; logikę `isAdmin` opartą o token — `/admin` dostępne lokalnie jak reszta UI właściciela.
- [x] Usunąć zależność od `updateUserDirectory` przy „logowaniu”.
- [x] Wyczyścić i18n `auth.json` i linki login/privacy z UI. _(`auth.json`, `nav.logout`, `legal.backToLogin`, linki do logowania; linki `/privacy` i `/terms` zniknęły razem z `DataSettingsPage` w sekcji 9.)_

---

## 4. Usunięcie Firebase (po eksporcie)

**Decyzja:** pełne sprzątanie po Firebase.

**Co → co:** RTDB + Auth + Admin SDK + reguły + emulatory + sekrety → zero.

- [x] Po udanym eksporcie (1.1) i ewentualnym purge (1.2): zastąpić `@firebase-config/*` warstwą SQLite / lokalnym API, potem usunąć cały `src/firebase/`. _(Klient `@lib/api` → lokalny serwer `server/`.)_
- [x] Usunąć pliki: `database.rules.json`, `firebase.json`, `.firebaserc`.
- [x] Usunąć skrypty npm: `firebase:deploy:rules`, `firebase:emulators`; plik `.env.test` (emulatory); flagę `VITE_USE_EMULATORS`.
- [x] Usunąć `tests/database-rules.test.ts` i e2e oparte o emulatory. _(Razem z `e2e/` i `playwright.config.ts`; usunięte też `@playwright/test`, `test:e2e*`, `dev:test`.)_
- [x] Usunąć deps: `firebase`, `firebase-admin`, `jose` (było tylko pod JWT Firebase).
- [x] Usunąć env: wszystkie `VITE_FIREBASE_*`, `FIREBASE_SERVICE_ACCOUNT` z `.env.example` / lokalnych `.env*`; zaktualizować `docs/setup.md`. _(Zrobione 2026-11-10: lokalny .env ma tylko XAI_API_KEY, secrets/ usuniete.)_
- [x] Usunąć instrukcje: `.github/instructions/firebase.instructions.md`, fragmenty firebase w `migrations.instructions.md` / Copilot. _(`migrations.instructions.md` i `api.instructions.md` przepisane pod SQL / `server/`.)_
- [x] Usunąć stare migracje RTDB: `migrations/001-*.ts` … `006-*.ts` (nie mylić z nowymi migracjami SQL).
- [x] Po eksporcie/purge: usunąć lokalnie `secrets/google-credentials.json` / service account (katalog `secrets/` już w gitignore) — nie trzymać zbędnie. _(Zrobione 2026-11-10: lokalny .env ma tylko XAI_API_KEY, secrets/ usuniete.)_
- [x] Usunąć skrypty Admin one-off po użyciu: `export-owner-data`, `purge-other-users`, `set-admin`, `set-trainer` (albo przenieść poza repo).

---

## 5. Usunięcie Vercel — tylko lokalny komputer

**Decyzja:** **bez** deployu Vercel. Frontend = Vite dev/preview lokalnie; API = lokalny proces Node z SQLite na dysku.

**Co → co:** `vercel.json` + serverless `api/` pod Vercel → lokalny serwer HTTP + plik SQLite.

- [x] Usunąć `vercel.json`; upewnić się, że `.vercel/` zostaje w `.gitignore` i nie jest używane.
- [x] Usunąć `@vercel/node` i skrypt `dev:api` oparty o `vercel dev`.
- [x] Przepisanie `api/`: _(`server/` — Hono + `@hono/node-server`, uruchamiany przez `tsx`.)_
  - mały lokalny serwer Node (np. `server/` albo `scripts/dev-server.ts` / Express / native `node:http`) serwujący m.in. `POST /api/ai/grok` (logika ze `api/ai/grok.ts` + `tools.ts`, bez Edge `runtime` / bez auth);
  - ten sam proces (lub towarzyszący) obsługuje CRUD SQLite dla frontendu (REST lub RPC) — decyzja implementacyjna, byle lokalnie na dysku.
- [x] npm scripts: np. `dev` (Vite), `dev:server` (API+SQLite), ewentualnie `dev:all` (równolegle); bez `vercel`. _(+ `start:server`.)_
- [x] Env **lokalny** `.env` (gitignore): zostaje co najmniej `XAI_API_KEY`; ścieżka do DB opcjonalnie `SQLITE_PATH=./data/preworkout.sqlite` (katalog `data/` w gitignore). Brak Firebase/Vercel secrets. _(Zrobione 2026-11-10: lokalny .env ma tylko XAI_API_KEY, secrets/ usuniete.)_
- [x] Zaktualizować `.env.example` pod ten zestaw.
- [x] Usunąć wzmianki Vercel z `docs/setup.md`, badge/tech stack w readme (przy porządkach docs). _(`docs/FEATURES.md` — przy porządkach w sekcji 12.)_

---

## 6. Migracja danych → lokalny SQLite

**Co → co:** drzewo Firebase → plik SQLite na dysku maszyny właściciela.

### 6.1 Model

- [x] **Profil właściciela** — settings/preferences Piotra (z dumpa, świadomy import). _(Zaimportowano 2026-11-10 z `private-export/2026-11-10T20-15-18-197Z`: profil (imię, wiek, wzrost, płeć, avatar) → wiersz `owner`. Preferencje z dumpa świadomie pominięte — zostają domyślne / ustawiane w aplikacji.)_
- [x] **People / clients** — osoby tworzone przez właściciela w DB (bez kont): profil + diary + calendar + categories (+ notatki). _(Schemat: `people` + `person_id` we wszystkich danych per osoba; UI w sekcji 7.)_
- [x] **AI chat history** — tabela SQLite (np. `chat_messages`: id, role, parts/json, attached_dataset, created_at, sort_index) zasilana z dumpa `users/{uid}/messages` jeśli właściciel wybierze import; runtime zapisuje tu nową historię. (Zrobione: tabela `chat_messages`; import z dumpa = skrypt z 6.2.)
- [x] **Bez** tabel pod: `userDirectory`, `limits`, `messageSends`, konta Auth, trainer\* (chyba że właściciel później świadomie zaimportuje fragment dumpa — domyślny schemat ich nie ma).

### 6.2 Implementacja

- [x] Runtime SQLite na Node lokalnie (np. `better-sqlite3`) — plik na dysku; **nie** sql.js-w-browser jako jedyne źródło prawdy, **nie** hosted Turso (decyzja: local disk).
- [x] Schemat + migracje SQL (nowy katalog, np. `db/migrations/`). _(`db/migrations/*.sql`, stosowane przy starcie serwera, tabela `schema_migrations`.)_
- [x] Opcjonalny skrypt importu: czyta `private-export/…` i **selektywnie** (właściciel wybiera) ładuje do SQLite — nie auto-import wszystkiego. _(`npm run import:owner -- --profile --diary --calendar --notes [--dir …] [--confirm]` = `scripts/import-owner-export.ts`; dry run domyślnie, zamiana wybranych części w jednej transakcji. Zaimportowano: profil, dziennik (135 wierszy), kalendarz (55 wpisów + 5 kategorii), notatki (12). Bez wiadomości czatu, preferencji, limitów, sharingPreferences, trainer\*.)_
- [x] Warstwa dostępu zamiast `diary.ts` / `calendar.ts` / `settings.ts` / `activity-categories.ts` / `messages.ts`. _(`src/lib/api/*` + `server/repository.ts`.)_
- [x] Przepisanie `DataContext` / `SettingsProvider`: request/response lub lokalne subskrypcje — **bez** `onValue` RTDB. _(Request/response; `subscribe*` w `@lib/api` robią refetch po każdej mutacji.)_

### 6.3 Lokalizacja pliku DB

- [x] Domyślnie np. `data/preworkout.sqlite` (gitignore); dokumentacja w `docs/setup.md`.

---

## 7. Profil właściciela + admin = zarządzanie osobami

| Było                                        | Ma być                                      |
| ------------------------------------------- | ------------------------------------------- |
| Profil = konto Google                       | Profil = właściciel (dane z dumpa / ręczne) |
| `/admin` = konta Auth + limity AI + trainer | `/admin` = CRUD osób w SQLite               |
| Self-signup użytkowników                    | Tylko właściciel tworzy people i ich dane   |

- [x] Przepisanie `AdminPage` / `AdminUserRow` / `AdminAnalyticsCard` — bez directory, limit modes, usage stats, set-trainer. _(`/admin` = lista osób: dodaj / edytuj / usuń z potwierdzeniem / przełącz; `AdminUserRow` i `AdminAnalyticsCard` usunięte.)_
- [x] Usunąć `src/firebase/admin.ts`, `message-limits.ts`. _(src/firebase/ usuniete w sekcji 4)_
- [x] UI CRUD osoby + edycja jej diary/calendar (UX do doprecyzowania w „Do rozważenia”). _(Globalny przełącznik aktywnej osoby w nagłówku sidebara; cała aplikacja działa na `/api/people/:personId/...`, wybór w localStorage, fallback do właściciela.)_
- [x] `ProfileSettingsPage` zostaje dla właściciela. _(Edytuje profil aktywnej osoby — dla właściciela to profil właściciela.)_

---

## 8. AI chat — właściciel, historia w SQLite, bez limitów

**Co → co:** limity dzienne / mode admina / `messageSends` → brak; historia w SQLite.

- [x] Usunąć `api/lib/check-message-limit.ts` (+ test) i wywołanie z grok handlera. _(Zrobione przy sekcji 3 — limit wymagał tokenu Firebase.)_
- [x] Usunąć client limit UI (`loadChatLimitStatus`, remaining/disabled w `Chat` / `ChatPage`). _(Zrobione przy sekcjach 4–6 — źródło limitów zniknęło razem z Firebase.)_
- [x] Nie przenosić `limits` / `messageSends` do SQLite; usunąć analytics oparte o nie (`getUserUsageStats`, `AdminAnalyticsCard`). _(`/admin` to na razie placeholder do sekcji 7.)_
- [x] Zostawić streaming Grok + `api/ai/tools.ts`; persistence → tabela `chat_messages` (sekcja 6.1). _(Teraz `server/routes/grok.ts` + `server/tools.ts`.)_
- [x] Env: `XAI_API_KEY` w lokalnym `.env` (w kodzie jest tylko Grok, nie Gemini).

---

## 9. Usunięcie stron: eksport/import UI, usuwanie konta, privacy, ToS

**Co → co:** self-serve SaaS pages → brak (backup = skrypt 1.1; zarządzanie danymi lokalnie).

- [x] Usunąć `/settings/data` → `DataSettingsPage`; wpisy w sidebar / title map.
- [x] Helpery `importAllUserData` / `loadAllUserData` / `validate-import` — tylko jeśli potrzebne skryptowi migracji; inaczej usunąć. _(Usunięte razem z endpointami `/export`, `/import`, `DELETE /data`; skrypt importu używa tylko `importPersonData` z `server/repository.ts`.)_
- [x] Usunąć `/privacy`, `/terms` (`PrivacyPage`, `TermsPage` + testy) i linki.
- [x] Usunąć i18n `legal.json`, `settings.dataAccount.*`. _(+ `settings.data`, `settings.dangerZone`, `nav.settingsData`)_
- [x] Usunąć e2e `account-deletion.spec.ts`.

---

## 10. Usunięcie Capacitor / mobile

**Decyzja:** apka **tylko** na lokalnym komputerze — Capacitor i plany mobile wyrzucamy.

- [x] Usunąć `docs/TODO-capacitor-mobile.md`.
- [x] Przeskanować repo pod kątem wzmianek Capacitor / native iOS / `@capacitor/*` i usunąć (obecnie głównie ten doc; brak zainstalowanych paczek Capacitor).
- [x] Usunąć / uprościć `IOSInstallPrompt` i PWA-orientowany copy (readme „mobile (PWA)”), skoro target = local desktop browser/tool. _(Usunięty `IOSInstallPrompt` + i18n `pwa.*`, meta `apple-mobile-web-app-*` i `apple-touch-icon`. Manifestu ani service workera nie było — nie dodajemy.)_

---

## 11. Testy — nie piszemy (zasada właściciela)

**Zasada właściciela:** testów (vitest / e2e) **nie piszemy, nie poprawiamy i nie utrzymujemy**. Plik testu, który odwołuje się do usuniętego kodu, po prostu kasujemy zamiast go edytować.

- [x] `package.json`: `test` / `test:e2e` / `validate` — no-op lub `validate` bez testów. _(Skrypty `test*` usunięte, `validate` = typecheck + lint. Usunięte wszystkie pliki `*.test.*`, `src/test/`, `vitest.config.ts` i deps vitest / @vitest/coverage-v8 / @testing-library/\* / jsdom.)_
- [x] Husky: `.husky/pre-commit` = lint-staged + typecheck (już bez testów); ewentualnie poluzować typecheck w trakcie pół-migracji.
- [x] Nie naprawiać starych e2e / rules tests — i tak znikają z Firebase/Vercel. _(e2e i rules tests usuniete w sekcji 4)_
- [x] Brak GitHub Actions workflows do wyłączania (tylko Copilot w `.github/`). _(Potwierdzone: brak `.github/workflows/`.)_

---

## 12. Porządki docs / deps (po implementacji)

- [x] `readme.md` — local-only, bez trainer/Firebase/Vercel/Auth/PWA mobile. _(Przepisany: opis, funkcje, `npm install`, `.env` z `XAI_API_KEY`, `npm run dev:all`, baza, `npm run import:owner`.)_
- [x] `docs/FEATURES.md`, `docs/setup.md` — stan docelowy.
- [x] `.github/instructions/*`, prompts. _(+ `copilot-instructions.md`: active person, brak testów; `new-page.prompt.md`: `AppRoutes.tsx` / `PAGE_TITLE_KEYS`, bez `TrainerRoute`.)_
- [x] Dead deps po cleanup (`firebase*`, `@vercel/node`, `jose`, …). _(firebase, firebase-admin, @vercel/node, jose, @playwright/test usuniete; w sekcji 11 vitest / @vitest/coverage-v8 / @testing-library/\* / jsdom; skan `rg` po imporcie — usunięte nieużywane `date-fns`.)_
- [x] Restyling „Chalk & Iron” (dark-first, shadcn / Radix / Tailwind bez zmian API): tło #0A0A0B, karty #131316, podniesione #1B1B1F, Ember #FF6B35 (primary) / Steel #7DD3FC (secondary), success / warning / destructive, kolory makro, `--chart-1..5`, font Geist (`@fontsource-variable/geist`), poświata ember u góry, górny highlight kart, radius 12px, `theme-color` i gradient logo.

---

## 13. Lokalny model AI (przełącznik xAI ⇄ lokalny)

**Decyzja właściciela:** obok xAI Grok (jedyne zewnętrzne źródło, bez Gemini) lokalny model przez Ollamę do: oceny wyników treningowych, dostosowywania planów, podsumowań cykli, śledzenia wagi / kcal / makro. Research, wybór modeli i pipeline: [`docs/LOCAL-AI.md`](docs/LOCAL-AI.md). Liczby liczy kod, LLM tylko interpretuje.

### 13.0 Przygotowanie (właściciel)

- [x] `ollama pull qwen3.5:9b` (główny) i `ollama pull qwen3.5:4b-q4_K_M` (fallback); opcjonalnie `SpeakLeash/bielik-11b-v3.0-instruct:Q4_K_M` do porównania PL. _(Wszystkie trzy w `ollama list`, 11.11.2026.)_ **Zmiana 11.11.2026:** zostaje tylko `qwen3.5:9b`; 4b i Bielik odinstalowane po 13.8.
- [x] Skrypt `scripts/setup-local.ps1` (`npm run setup:local`): npm install, `OLLAMA_CONTEXT_LENGTH` + restart Ollamy, kontrola / `-PullMissing` modeli, `.env` (modele, `-RemoveXaiKey` z kopią), kopia bazy, `-Warmup`, start `dev:all` i `-Open` /system — opis w `docs/setup.md`.
- [x] Ollama uruchomiona (`ollama serve` / autostart), `ollama ps` pokazuje `100% GPU` przy `num_ctx` 8192. _(11.11.2026, RTX 4070 Laptop 8 GB: `qwen3.5:9b` 100% GPU / 5,6 GB dopiero z `OLLAMA_FLASH_ATTENTION=1` + `OLLAMA_KV_CACHE_TYPE=q8_0` (bez nich 12%/88% CPU/GPU) — ustawia to `setup:local`; `4b` 100% GPU / 3,4 GB; Bielik 11B nie mieści się (19%/81%).)_

### 13.1 Provider + przełącznik

- [x] `server/ai/provider.ts`: `xai` (`@ai-sdk/xai`) / `local` (`@ai-sdk/openai-compatible`, `OLLAMA_BASE_URL` + `/v1`, `OLLAMA_MODEL`; `OLLAMA_FALLBACK_MODEL` usunięty 11.11.2026 — jeden model lokalny). `OLLAMA_NUM_CTX` odpada — kontekst ustawia Ollama (`OLLAMA_CONTEXT_LENGTH`), API zgodne z OpenAI go nie przyjmuje.
- [x] Ogólny endpoint `POST /api/people/:personId/ai/chat` (SSE jak dziś); `/api/ai/grok` usunięty.
- [x] `GET /api/ai/status` — dostępność xAI (klucz) i Ollamy (`/api/tags`, czy model pobrany).
- [x] `aiProvider: 'xai' | 'local'` w `app_preferences` (globalnie; dopóki nie wybrany: `local` gdy Ollama działa i model jest pobrany, inaczej `xai` gdy jest `XAI_API_KEY`, inaczej `local`).
- [x] Przełącznik w nagłówku czatu + w Preferencjach; wyłączona opcja z podpowiedzią, gdy provider niedostępny; bez automatycznego fallbacku na xAI.
- [x] Zapisywać provider + model przy odpowiedziach / raportach. — odpowiedzi czatu (`004_chat_provider.sql`); raporty dojdą w 13.5.
- [x] i18n PL+EN, `.env.example`, `docs/setup.md`, `docs/FEATURES.md`.
- [x] Szybka kontrola Ollamy zamiast 5-min timeoutu: `/api/ps` + jawne ładowanie modelu z limitem (`OLLAMA_LOAD_TIMEOUT_MS`, błędy `ollama_load_failed` / `ollama_load_timeout`), watchdog ciszy w trakcie generowania (`OLLAMA_IDLE_TIMEOUT_MS`, `ollama_timeout`), zdarzenie SSE „ładowanie modelu”, `POST /api/ai/warmup`.

### 13.2 Analityka deterministyczna

- [x] `server/analytics/`: waga (średnia 7d, tempo kg/tydz.), kcal i makro (średnie, białko g/kg, adherence logowania), treningi (sesje/tydz. wg kategorii, przerwy), raport cyklu z porównaniem do poprzedniego.
- [x] % dni w ±10% celu kcal (i makro) — cel dzienny osoby w `nutrition_goals` (`005_nutrition_goals.sql`), zapis z Kalkulatora, `GET/PUT /goals`, karta na dashboardzie, `get_profile` / `get_nutrition_summary`.
- [x] Historia celu — `010_nutrition_goal_history.sql`, wersja na dzień przy każdym zapisie, % dni w celu liczony względem celu obowiązującego danego dnia, `GET /goals/history`, lista w Kalkulatorze.
- [x] Endpointy `GET /api/people/:personId/analytics/...` — `summary`, `exercises`, `cycle` (`?days=` lub `?from&to`).
- [x] Karty na dashboardzie (trend wagi, średnie makro, adherence, treningi/tydzień) + tabela progresu ćwiczeń; zakres 7 / 28 / 90 dni.

### 13.3 Narzędzia i kontekst

- [x] Narzędzia read-only przypięte do `personId` po stronie serwera: `get_profile`, `get_nutrition_summary`, `get_weight_trend`, `get_training_summary`, `get_notes`, `get_cycle_report` (+ istniejące `calculate_daily_calories`) — oraz `get_exercise_progress` i `search_exercises` (FTS5 od 13.7).
- [x] Blok faktów (profil + analityka 7/28 dni + surowe ~14 dni) zamiast wysyłania całego datasetu z klienta — `server/ai/context.ts` (+ aktywny plan, ostatnie treningi).
- [x] Prompt `chat`, odpowiedź w języku UI, `stopWhen` maks. 4 kroki (lokalnie; xAI 5).
- [x] Prompty `evaluate`, `cycle_summary`, `nutrition_summary` + pre-fetch danych dla zadań raportowych (`server/ai/prompts.ts`, `prefetch.ts`, rejestr zadań `tasks.ts`).
- [x] Prompt `adjust_plan` + pre-fetch (z 13.6) — `plan_adjustment` w `prompts.ts`, fakty w `planAdjust.ts`.

### 13.4 Ustrukturyzowane dane treningowe

- [x] Migracja: `workout_logs` (ćwiczenie, serie, powtórzenia / czas utrzymania, obciążenie, RPE, notatka; powiązanie z wpisem kalendarza), `training_plans` + pozycje + cykle (daty od–do). — `002_training.sql`: `workout_sessions` / `workout_exercises` / `workout_sets`, `training_plans` / `plan_days` / `plan_exercises`, `exercises` z `modality` pod późniejszą siłownię.
- [x] API + UI do logowania wyników i edycji planu (per aktywna osoba), i18n PL+EN. — `/workouts`, `/plans`, `/exercises`, logowanie z dnia planu, treningi w widoku dnia kalendarza.
- [x] Analityka progresu ćwiczeń (max powtórzenia / czas / obciążenie, objętość) w raporcie cyklu — `server/analytics/exercises.ts`, porównanie z poprzednim okresem.
- [x] Podpowiedzi RPE / RIR (shadcn `Tooltip`, najechanie i fokus z klawiatury, EN + PL): pola serii w dzienniku treningu, RPE sesji, docelowe RPE w edytorze planu, lista treningów, propozycje zmian planu — `src/components/training/TermTooltip.tsx`, klucze `training.terms.*`.
- [x] Wersje robocze planu i treningu (nowe i edytowane): każda zmiana od razu w localStorage i z opóźnieniem ~400 ms w tabeli `drafts` (`011_drafts.sql`, `GET/PUT/DELETE …/drafts/:kind/:key`); przy otwarciu automatyczne przywrócenie nowszej kopii („Przywrócono wersję roboczą · zapisano HH:MM”), „Wyczyść wersję roboczą” z potwierdzeniem (powrót do ostatnio zapisanej wersji / pustego formularza), czyszczenie po zapisie i usunięciu; ostrzeżenie przy zamykaniu karty i przy przejściu w aplikacji (`useBlocker`, router danych `createBrowserRouter`).
- [x] Struktura logu dla treningów z notatek (`013_workout_groups.sql`): `group_id` (superseria / para „A + B”), `sequence` (kombinacja / flow „A -> B -> C” jako jedna seria, zapisana pod pierwszym ćwiczeniem i pomijana w analityce progresu); bloki na czas w `duration_seconds` (pole „Czas” w serii, gdy jest ustawione). Edytor pokazuje „Superseria A” i „Kombinacja”.
- [x] **Szybki zapis / Quick log** (`/workouts/quick`, przycisk na stronie treningów, EN + PL): wklejone notatki czyta `qwen3.5:9b` (główny parser, literówki i skróty) — krok 1: `search_exercises` dla każdej nazwy (FTS5 + trigramy + aliasy), krok 2: JSON (structured output) w tej samej rozmowie; kod tylko waliduje JSON i liczby (data, czas, serie, przerwy) i mapuje nazwy na kanoniczne angielskie nazwy z bazy. Ekran przeglądu: dopasowania (przez alias / najbliższe), nierozpoznane oznaczone z propozycjami, wyborem z biblioteki, „Pomiń” i „Dodaj jako alias”; dalej wynik trafia do wersji roboczej nowego treningu i zapisuje się normalnie w edytorze (notatki + stan przeglądu w localStorage, oryginalny tekst w notatkach treningu). Brak modelu = czytelny błąd, bez zastępczego parsera. Sprawdzone na kopii bazy (`SQLITE_PATH` tymczasowy) przykładem z 9.11.2026 i wersją z literówkami (`chest to bar pulups`, `straigth bar dip`, `tuck front lver`) w PL i EN: data, 150 min, serie 8,8,8 / 6,6,6, przerwy 180 s, superseria Bar Pullover + Straight Bar Dip, Handstand Hold 45 min z notatką „floor / paralettes”, kombinacja L-Sit Pull-Up → Bar Pullover → Straight Bar Dip → … → Tuck Front Lever; „negative pull-over” bez odpowiednika w bibliotece = do wyboru w przeglądzie.

### 13.5 Raporty (ocena wyników, podsumowanie cyklu)

- [x] Tabela `ai_reports` (osoba, typ, zakres dat, provider, model, treść, data) — `007_ai_reports.sql` (+ `lang`, `focus`, `facts` JSON).
- [x] Generowanie oceny tygodnia / cyklu i podsumowania cyklu; widok listy raportów per osoba — `/reports`: ocena wyników, podsumowanie cyklu (zakres z aktywnego planu), waga / kcal / makro; SSE, zapis, lista, usuwanie.
- [x] Raporty w języku interfejsu (PL / EN) łącznie z nagłówkami i nagłówkami tabel (nagłówki podawane modelowi w danym języku); nazwy ćwiczeń zawsze po angielsku jak w bazie, oznaczane `[[Nazwa]]` i rozwiązywane w UI (dokładna nazwa / alias, potem FTS5 z kontrolą podobieństwa; nierozpoznane = zwykły tekst) jako wyróżniony chip z podpowiedzią (kategoria, rodzaj, poziom, mięśnie, sprzęt, łatwiejsze / trudniejsze, opis) — także w czacie (`ExerciseMarkdown`, `useExerciseRefs`, `src/lib/exerciseRefs.ts`).

### 13.6 Dostosowanie planu

- [x] Structured output (schemat zod) z propozycją zmian planu + uzasadnieniem — `proposalSchema` (JSON schema, refy D1/E1), rozwiązywanie na id + nazwy przez FTS5, `008_plan_proposals.sql`.
- [x] Widok różnic, akceptacja / odrzucenie przez trenera, zapis nowej wersji planu (model nic nie zapisuje sam) — `/plans/:planId/adjust`, zaznaczanie zmian, kontrola nieaktualnej propozycji (409), poprzednia wersja w `plan_before`.
- [x] Walidacja JSON korekty planu na `qwen3.5:9b` (11.11.2026, tymczasowa kopia bazy przez `SQLITE_PATH`, przykładowy plan kalisteniczny + 5 treningów, PL i EN; prawdziwa baza bez zmian): JSON zgodny ze schematem, wszystkie refy rozwiązane. Poprawki: fakty z `easier` / `harder` dla każdego ćwiczenia, odrzucanie drugiej zmiany tego samego ćwiczenia, „replace X na X” → `update` (lub pominięte bez zmian pól), reguły kierunku progresji w prompcie (górny zakres przy RPE ≤ 8 → progresja, RPE ≥ 9,5 → bez zmian, negatywy nigdy jako progresja), polecenia trenera mają pierwszeństwo (limit liczby zmian respektowany), uzasadnienia w języku odpowiedzi z angielskimi nazwami ćwiczeń.

### 13.7 Baza wiedzy

- [x] Import [Martjn/calisthenics_exercises](https://huggingface.co/datasets/Martjn/calisthenics_exercises) (Apache-2.0) i [RafaelJaime/calisthenics_exercises](https://huggingface.co/datasets/RafaelJaime/calisthenics_exercises) (CC0) do tabeli `exercises` (źródło + licencja) — `003_seed_exercises.sql`, 254 ćwiczenia, generator w `db/seeds/`.
- [x] Wyszukiwanie FTS5 po bibliotece ćwiczeń + narzędzie AI `search_exercises` — `006_exercises_fts.sql` (triggery), `server/ai/knowledge.ts` (bm25, prefiks, dokładna nazwa najpierw, fallback OR / LIKE), `GET /api/exercises/search`.
- [x] Seed siłowni (`modality = 'gym'`) z [free-exercise-db](https://github.com/yuhonas/free-exercise-db) (public domain) — patrz `docs/LOCAL-AI.md`. _(`009_seed_gym_exercises.sql`: 858 ćwiczeń (siłownia / mobilność / cardio), generator `db/seeds/build_gym_exercises.py`, duplikaty i istniejące nazwy pomijane.)_
- [x] Strona ćwiczeń korzysta z wyszukiwania FTS5 (`GET /api/exercises/search`, ranking z serwera, debounce, filtr po rodzaju; filtr po stronie klienta jako fallback).
- [x] Aliasy ćwiczeń (11.11.2026): `012_exercise_aliases.sql` dopisuje 65 popularnych nazw alternatywnych (tylko prawdziwe synonimy, np. Australian Pull-Up / Bodyweight Row → Inverted Row, Press-Up → Push-Up, Hollow Hold → Hollow Body Hold, OHP → Standing Military Press; Chin-Up i Muscle-Up zostają osobnymi ćwiczeniami) do istniejącej kolumny `exercises.aliases` (już w indeksie FTS5, aktualizowanym triggerem). Każdy sprawdzony z bazą: ćwiczenie docelowe istnieje, alias nie jest nazwą ani aliasem innego ćwiczenia.
- [x] Edycja aliasów na stronie ćwiczeń (dodaj / usuń, EN + PL): walidacja w UI i w API (`PUT /api/exercises/:id/aliases`) — bez duplikatów, nie nazwa tego ćwiczenia, bez kolizji z nazwą / aliasem innego ćwiczenia (porównanie bez wielkości liter, interpunkcji, spacji i liczby mnogiej); nowe / zmienione ćwiczenie nie może dostać nazwy będącej aliasem innego. Tooltip ćwiczenia w raportach / czacie pokazuje aliasy (tylko odczyt).
- [x] Aliasy rozwiązywane do kanonicznej angielskiej nazwy z bazy: `search_exercises` (dokładny alias na górze, zwraca `name` + `aliases`), `[[Nazwa]]` w raportach / czacie (alias → chip z nazwą z biblioteki), dopasowanie w korekcie planu (`resolveExerciseName`: nazwa → alias → FTS5); prompt każe pisać nazwę z biblioteki zamiast aliasu.
- [x] `docs/coach/*.md` — metodyka trenera (progresje, deload, kryteria przejścia), wczytywana do promptów wg zadania. _(`progressions.md`, `periodization.md`, `nutrition.md` ze źródłami (ACSM 2009, Schoenfeld 2017 / 2021, Bell 2023, Morton 2018, Helms 2014, Iraki 2019) i oznaczonymi regułami trenera; `server/ai/coach.ts`, `coach` w `tasks.ts`, narzędzie czatu `get_coach_notes`.)_

### 13.8 Strojenie

- [x] Strona **System** (`/system`, wzorem SwipeStats): pipeline AI krok po kroku, modele (główny / zapasowy / xAI / pobrane, stan w pamięci), które zadanie używa którego modelu, zasoby Ollamy, historia użycia, przycisk „Załaduj model teraz” — `GET /api/system`, EN + PL.
- [x] Podpowiedź w prompcie czatu: przed zaproponowaniem ćwiczeń wywołać `search_exercises` i używać tylko zwróconych ćwiczeń z dokładnymi nazwami z biblioteki.
- [x] Tooltipy RPE / RIR także w linii celu na karcie ćwiczenia w treningu i przy „Śr. RPE” na pulpicie (`TermText`).
- [x] Ręczne porównanie xAI vs `qwen3.5:9b` vs Bielik na kilku realnych scenariuszach (bez testów automatycznych); wybór domyślnego modelu, `num_ctx`, liczby kroków. _(11.11.2026, bez xAI (brak klucza), `data/model-comparison-2026-11-11-01-38.md`: domyślny `qwen3.5:9b` (fakty poprawne, dobry polski, czat 9-20 s, raporty 16-28 s, 1. token ~1 s), zapasowy `qwen3.5:4b-q4_K_M` (2x szybszy, ale myli liczby i miesza angielski), Bielik odpada (raporty po angielsku, przecieka rozumowanie, 25-77 s). Kontekst 8192, kroki czatu 4 (lokalnie wystarczają 1-2), raporty 1 krok z pre-fetchem. Korekta planu JSON nieprzetestowana — brak aktywnego planu.)_
- [x] Tylko jeden model lokalny (decyzja właściciela 11.11.2026): usunięte `OLLAMA_FALLBACK_MODEL` (`.env` z kopią, `.env.example`, `provider.ts`, `/api/ai/status`, strona System — tylko główny + ogólnie „inne pobrane”), `-FallbackModel` / `-ExtraModels` w `setup:local` (skrypt usuwa starą linię z `.env`), przykłady w `compare:models` i dokumentacji; `qwen3.5:4b-q4_K_M` i Bielik v3 odinstalowane (`ollama rm`).
- [x] Przygotowane do 13.8: `scripts/model-scenarios.json` (9 scenariuszy na realnych danych: czat PL/EN z narzędziami, 3 raporty, korekta planu + kryteria oceny) i `npm run compare:models -- --models a,b [--xai] [--only id]` → `data/model-comparison-*.md` (baza tylko do odczytu, czasy + odpowiedzi do ręcznej oceny). Uruchamia właściciel (ładuje modele na GPU).
- [x] Pierwszy przebieg 13.8 (11.11.2026, `data/model-comparison-2026-11-11-01-19.md`): qwen3.5 myśli przed odpowiedzią (9b: 80-115 s do 1. tokenu raportu) → `OLLAMA_REASONING_EFFORT=none` domyślnie (krótka odpowiedź ~2 s); Bielik pisze raporty po angielsku i dopowiada fakty; okno 28 dni bez danych → dodane scenariusze z danymi (luty-marzec 2026). Do powtórzenia z nowymi ustawieniami.

---

## Kolejność wykonania

1. Gitignore `private-export/` (+ `data/` pod SQLite).
2. **Pełny eksport** Piotra (1.1) → weryfikacja dumpa.
3. **Dopiero potem** purge innych użytkowników (1.2).
4. Lokalny serwer + schemat SQLite; opcjonalny selektywny import z dumpa.
5. Usunięcie auth, Vercel, Firebase, Capacitor, trainer, legal/data pages, limitów AI.
6. Admin = people CRUD; profil właściciela; AI z historią w SQLite.
7. Wyłączenie testów; cleanup deps/env/docs; usunięcie `secrets/` service account.

---

## Do rozważenia

Wszystkie punkty zostały zdecydowane (reszta z poprzedniej listy przeniesiona do zadań powyżej):

1. ~~**UX „osób” vs ekrany właściciela** — czy diary/calendar osoby edytuje się tymi samymi stronami co profil właściciela (przełącznik aktywnej osoby), czy tylko z `/admin`? Ustalić przed przepisaniem `DataContext`.~~ **Zdecydowane (właściciel):** globalny przełącznik aktywnej osoby — te same strony dla każdej osoby; preferencje UI (język, layout) globalne. Zrobione w sekcji 7.

2. ~~**Kształt lokalnego API** — jeden proces Node (AI + SQLite CRUD) vs Vite middleware vs dwa procesy; konkretny framework (surowy `node:http` / Express / Hono). Ważne: bez Vercel, bez auth, SQLite na dysku.~~ **Zdecydowane:** jeden proces Node (Hono + tsx, `server/`), Vite proxy `/api`; `npm run dev:all` (sekcja 5).

3. ~~**Selektywny import z dumpa** — UI/CLI do wyboru: settings, diary, calendar, messages, (ew. świadomie trainer history mimo że feature znika). Domyślnie nie importować limits/messageSends/connectionów.~~ **Zdecydowane:** CLI `scripts/import-owner-export.ts` (sekcja 6.2); właściciel wybrał profil, dziennik, kalendarz i notatki.

4. ~~**i18n po wycięciu** — czy zostawić en+pl dla core UI, czy uprościć do jednego języka (właściciel PL). Martwe klucze trainer/auth/legal i tak usunąć.~~ **Zdecydowane (właściciel):** UI zostaje po angielsku i po polsku; martwe klucze trainer/auth/legal/pwa/data usunięte.

5. ~~**Realtime UX** — zamienniki `onValue` (poll, ręczne invalidate, lekkie eventy w procesie Node). Nie blokuje startu, ale wpływa na odczucie „live” dashboardu.~~ **Zdecydowane:** request/response + ręczne invalidate (refetch po każdej mutacji) w `src/lib/api/store.ts` (sekcja 6.2); bez pollingu.

6. ~~**Gemini** — w kodzie tylko Grok; ewentualnie dodać później świadomie, nie jest w zakresie cleanup.~~ **Zdecydowane (właściciel):** bez Gemini; xAI Grok zostaje jedynym zewnętrznym źródłem, dochodzi lokalny model (sekcja 13).

7. ~~**GDPR delete / anonymize** — `deleteAllUserData` nie portować; multi-user + retencja `messageSends` znika.~~ **Zdecydowane:** nie portowane — usuwanie danych = usunięcie osoby w `/admin` (cascade); `/settings/data` i endpoint `DELETE /data` usunięte (sekcja 9).
