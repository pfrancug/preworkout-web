# Deploy na Vercel (Turso + xAI)

Gałąź `deploy/vercel-noai`. Lokalnie aplikacja działa jak dotychczas: better-sqlite3 i AI przez Ollama (`qwen3.5:9b`). W chmurze baza to Turso (libsql), a AI to xAI (Grok) — nigdy Ollama.

## Jak to działa

- Frontend: statyczny build Vite. `VITE_AI_ENABLED=true` pokazuje czat, raporty, quick log, adjust planu, reprocess, ustawienia AI i stronę System. W skrypcie buildu domyślnie jest `false`, jeśli zmienna nie jest ustawiona przy buildzie.
- API: ta sama aplikacja Hono (`server/app.ts`) jako jedna funkcja Vercel (`server/vercel.ts`), Node 24.
- Build: `npm run build:vercel` (`scripts/build-vercel.mjs`) tworzy `.vercel/output` (Build Output API v3): `static/` + `functions/api.func` (esbuild bundle + `db/migrations` + `docs/coach` + natywny `libsql`) + `config.json` (pliki, `/api/*` -> funkcja, reszta -> `index.html`). Funkcja ma `maxDuration: 300` (maksimum Hobby Fluid Compute), bo czat z narzędziami i rozumowaniem Grok często przekracza 60 s.
- Baza: Turso (libSQL) przez pakiet `libsql` (API jak better-sqlite3, synchronicznie) jako embedded replica w `/tmp`; odczyty lokalnie, zapisy na primary, `sync()` przed każdym requestem i po zapisie. Migracje stosują się same przy starcie funkcji.
- Lokalnie nadal better-sqlite3 i `data/preworkout.sqlite`, nawet gdy `.env` ma `DATABASE_URL`. libsql tylko przy `DB_DRIVER=libsql` albo na Vercel (`VERCEL=1`, chyba że `DB_DRIVER=sqlite`).
- Ochrona: `APP_PASSWORD` -> ekran logowania, podpisane ciasteczko httpOnly (180 dni). Bez `APP_PASSWORD` brak ochrony. Dodatkowo można włączyć Vercel Deployment Protection.
- AI na serwerze: `AI_ENABLED=true` włącza `/api/**/ai/**` i `/api/system`. W chmurze (Vercel albo `DB_DRIVER=libsql`) provider jest zawsze xAI (`@ai-sdk/xai`) — Ollama nie jest wywoływana. Domyślny model: `grok-4.7` (aktualny Grok z tool calling i structured output), do nadpisania przez `XAI_MODEL`. Lokalnie zostaje Ollama, chyba że ustawisz `AI_PROVIDER=xai` (albo `XAI_PROVIDER=xai`) przy obecnym `XAI_API_KEY`.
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
- opcjonalnie: `SESSION_SECRET` (inaczej wyprowadzany z hasła)
- opcjonalnie: `AI_PROVIDER=xai` (w chmurze i tak wymuszone)

Bez `AI_ENABLED=true` i `VITE_AI_ENABLED=true` AI zostaje wyłączone (domyślne zachowanie funkcji i buildu).

## Baza w chmurze

```
npm run db:cloud -- migrate              # schemat + biblioteka ćwiczeń + osoba owner
npm run db:cloud -- copy-local           # dry run: liczby wierszy lokalnie
npm run db:cloud -- copy-local --yes     # pełna kopia lokalnej bazy do Turso (zastępuje dane w chmurze) + weryfikacja
npm run db:cloud -- status               # liczby wierszy w chmurze
```

`copy-local` czyta lokalną bazę tylko przez kopię (backup do pliku tymczasowego), oryginału nie zmienia.

## Znane ograniczenia libsql 0.5 (obejścia w `server/db.ts`)

- ponowne użycie prepared statement z innymi parametrami zwraca złe wiersze -> nowy natywny statement przy każdym wykonaniu;
- nazwane parametry (`@x`) przy zapisach na primary crashują proces -> zamiana na `?`;
- `get()` dokleja `_metadata` -> usuwane; `pluck()` w `get()` obsłużone ręcznie.
