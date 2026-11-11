# Dane w lokalnym SQLite (schemat, import z eksportu Firebase)

> Zrobione — punkty przeniesione z [`todo.md`](../../todo.md) 11.11.2026 bez zmian treści (numeracja sekcji jak w dawnym `todo.md`). Aktualny opis działania: [`docs/FEATURES.md`](../FEATURES.md).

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
