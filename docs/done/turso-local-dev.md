# Lokalny `dev:all` na bazie Turso

**Decyzja:** lokalny serwer deweloperski (`npm run dev:all`) używa tej samej bazy Turso / libsql co produkcja. Ścieżka better-sqlite3 / `data/preworkout.sqlite` nie jest już opcją runtime. Jedyna różnica lokalnego środowiska to możliwość przełączenia modelu AI na Ollamę (`qwen3.5:9b`) przez `AI_PROVIDER=local` albo przełącznik w aplikacji. Na Vercel (`VERCEL=1`) provider jest zawsze xAI.

- Wymagane w lokalnym `.env`: `DATABASE_URL` i `DATABASE_TOKEN` (te same co w projekcie Vercel). Wartości nigdy nie są wypisywane.
- `usesLibsql()` jest zawsze prawdziwe; brak URL-a to błąd przy starcie.
- Historyczny plik `data/preworkout.sqlite` można skopiować skryptem `db:cloud copy-local` (dry run bez `--yes`); oryginał nie jest nadpisywany ani usuwany.
- Porównanie przed przełączeniem (11.11.2026): kopia `data/preworkout.sqlite.bak-20261111-233317`. Dane unikalne tylko lokalnie: brak. Turso było z przodu (plany treningowe, sesje, dodatkowe wpisy kalendarza i jedno ćwiczenie własne).
