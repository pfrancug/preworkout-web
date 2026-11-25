# Deploy na Vercel (Turso + xAI)

Gałąź `deploy/vercel-noai` (ta sama do produkcji i do lokalnego `npm run dev:all`). Baza jest zawsze Turso (libsql) — lokalnie i w chmurze to ten sam primary. Jedyna różnica lokalnego środowiska: można przełączyć AI na Ollamę (`qwen3.5:9b`). W chmurze AI to zawsze xAI (Grok) — nigdy Ollama.

## Jak to działa

- Frontend: statyczny build Vite. `VITE_AI_ENABLED=true` pokazuje czat, raporty, quick log, adjust planu, reprocess, ustawienia AI i stronę System. W skrypcie buildu domyślnie jest `false`, jeśli zmienna nie jest ustawiona przy buildzie.
- API: ta sama aplikacja Hono (`server/app.ts`) jako jedna funkcja Vercel (`server/vercel.ts`), Node 24.
- Build: `npm run build:vercel` (`scripts/build-vercel.mjs`) tworzy `.vercel/output` (Build Output API v3): `static/` + `functions/api.func` (esbuild bundle + `db/migrations` + `docs/coach` + natywny `libsql`) + `config.json` (pliki, `/api/*` -> funkcja, reszta -> `index.html`). Funkcja ma `maxDuration: 300` (maksimum Hobby Fluid Compute), bo czat z narzędziami i rozumowaniem Grok często przekracza 60 s.
- Baza: Turso (libSQL) przez pakiet `libsql` (API jak better-sqlite3, synchronicznie) jako embedded replica w `/tmp`; odczyty lokalnie, zapisy na primary, `sync()` przy starcie, po zapisie oraz najwyżej raz na 2 s przed requestem (`DATABASE_SYNC_MIN_MS`). Migracje stosują się same przy starcie funkcji.
- Lokalny `npm run dev:all` wymaga `DATABASE_URL` + `DATABASE_TOKEN` w `.env` (te same co produkcja) i łączy się z Turso przez embedded replica, tak jak funkcja na Vercel. Historyczny plik `data/preworkout.sqlite` nie jest już używany przez aplikację.
- Generowanie AI (czat, utworzenie planu, korekta) nie jest przerywane, gdy klient się rozłączy: praca idzie w tle, na Vercel funkcję trzyma `waitUntil` (`@vercel/functions`, w granicach `maxDuration` 300), wynik i status zadania są w tabeli `ai_jobs`. Klient po powrocie na kartę odpytuje status albo odświeża listę planów / konwersację.
- Konta: Sign in with Apple (web: przekierowanie `/api/auth/apple/start` -> Apple -> `POST /api/auth/apple/callback`; iOS: `POST /api/auth/apple/native` z identity tokenem, w odpowiedzi token Bearer). Każde konto (`users`) ma własne profile (`people.user_id`), preferencje (`user_preferences`) i własne ćwiczenia (`exercises.user_id`); biblioteka (`user_id IS NULL`) jest wspólna. Sesje to losowe tokeny (hash w tabeli `sessions`, 180 dni) w ciasteczku httpOnly `pw_session` albo w nagłówku `Authorization: Bearer`.
- Tymczasowo: `APP_PASSWORD` loguje na konto `owner-user` (wszystkie dane sprzed kont; Piotr). Działa też stare podpisane ciasteczko z iOS 0.1.4. Po powiązaniu konta z Apple (Ustawienia -> Konto -> „Powiąż z Apple”) i wydaniu iOS z logowaniem Apple usuń `APP_PASSWORD` — sesje z hasła wygasną. Bez zmiennych `APPLE_*` przycisk Apple jest ukryty, a logowanie hasłem działa dalej.
- Usunięcie konta: `DELETE /api/auth/account` (Ustawienia -> Konto) usuwa wszystkie dane konta i unieważnia token Apple. Konta właściciela (`is_admin`) nie można usunąć.
- Lokalnie (bez `APP_PASSWORD`, bez `APPLE_*`, poza Vercel) logowania nie ma: każde żądanie to `owner-user`.
- AI na serwerze: `AI_ENABLED=true` włącza `/api/**/ai/**` i `/api/system`. Na Vercel (`VERCEL=1`) provider jest zawsze xAI (`@ai-sdk/xai`) — Ollama nie jest wywoływana. Domyślny model: `grok-4.7` (aktualny Grok z tool calling i structured output), do nadpisania przez `XAI_MODEL`. Lokalnie domyślnie Ollama (`AI_PROVIDER=local`), albo xAI gdy ustawisz `AI_PROVIDER=xai` (albo `XAI_PROVIDER=xai`) przy obecnym `XAI_API_KEY`. Przełącznik w aplikacji działa tylko poza Vercel.
- Notatki metody trenera (`docs/coach/*.md`) są kopiowane do funkcji Vercel (`includeFiles` + kopia w buildzie), bo AI czyta je w runtime.

## Ustawienia projektu Vercel

| Ustawienie        | Wartość                                          |
| ----------------- | ------------------------------------------------ |
| Framework Preset  | Other (`"framework": null` w `vercel.json`)      |
| Root Directory    | `./`                                             |
| Build Command     | `npm run build:vercel` (z `vercel.json`)         |
| Output Directory  | brak (build tworzy `.vercel/output`)             |
| Install Command   | domyślne (`npm install`)                         |
| Node.js           | 24.x (funkcja: `nodejs24.x` w `.vc-config.json`) |
| Production Branch | `deploy/vercel-noai`                             |

Zmienne środowiskowe (Production i Preview):

- `DATABASE_URL` — `libsql://...` (Turso)
- `DATABASE_TOKEN` — token Turso
- `APP_PASSWORD` — hasło do aplikacji
- `XAI_API_KEY` — klucz API xAI (typ sensitive)
- `AI_ENABLED=true` — włącza endpointy AI w funkcji (bez tego domyślnie `false`)
- `VITE_AI_ENABLED=true` — musi być ustawione na etapie **buildu**, żeby frontend pokazał funkcje AI
- opcjonalnie: `XAI_MODEL` (domyślnie `grok-4.7`)
- `SESSION_SECRET` — losowy sekret (np. `openssl rand -hex 32`): podpisuje stan logowania Apple i szyfruje refresh token Apple. Ustaw przed powiązaniem z Apple (bez niego wyprowadzany z `APP_PASSWORD`)
- `APPLE_TEAM_ID` — Team ID z Apple Developer
- `APPLE_BUNDLE_ID` — bundle id aplikacji iOS (logowanie natywne)
- `APPLE_SERVICES_ID` — Services ID (web), domena `preworkout.fit`, return URL `https://preworkout.fit/api/auth/apple/callback`
- `APPLE_SIGNIN_KEY_ID`, `APPLE_SIGNIN_PRIVATE_KEY` — klucz Sign in with Apple (.p8, cała treść PEM; `\n` dozwolone)
- opcjonalnie: `AI_PROVIDER=xai` (w chmurze i tak wymuszone)

Bez `AI_ENABLED=true` i `VITE_AI_ENABLED=true` AI zostaje wyłączone (domyślne zachowanie funkcji i buildu).

## Baza w chmurze

```
npm run db:cloud -- migrate              # schemat + biblioteka ćwiczeń + osoba owner
npm run db:cloud -- copy-local           # dry run: liczby wierszy lokalnie
npm run db:cloud -- copy-local --yes     # pełna kopia lokalnej bazy do Turso (zastępuje dane w chmurze) + weryfikacja
npm run db:cloud -- status               # liczby wierszy w chmurze
```

`copy-local` czyta ewentualny historyczny plik lokalny (`SQLITE_PATH`, domyślnie `./data/preworkout.sqlite`) tylko przez kopię, oryginału nie zmienia. Nie uruchamiaj go, jeśli chmura ma nowsze dane — najpierw porównaj liczby wierszy.

## Znane ograniczenia libsql 0.5 (obejścia w `server/db.ts`)

- ponowne użycie prepared statement z innymi parametrami zwraca złe wiersze -> nowy natywny statement przy każdym wykonaniu;
- nazwane parametry (`@x`) przy zapisach na primary crashują proces -> zamiana na `?`;
- `get()` dokleja `_metadata` -> usuwane; `pluck()` w `get()` obsłużone ręcznie.
