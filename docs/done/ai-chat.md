# Czat AI (historia w SQLite, narzędzia, blok faktów)

> Zrobione — punkty przeniesione z [`todo.md`](../../todo.md) 11.11.2026 bez zmian treści (numeracja sekcji jak w dawnym `todo.md`). Aktualny opis działania: [`docs/FEATURES.md`](../FEATURES.md).

## 8. AI chat — właściciel, historia w SQLite, bez limitów

**Co → co:** limity dzienne / mode admina / `messageSends` → brak; historia w SQLite.

- [x] Usunąć `api/lib/check-message-limit.ts` (+ test) i wywołanie z grok handlera. _(Zrobione przy sekcji 3 — limit wymagał tokenu Firebase.)_
- [x] Usunąć client limit UI (`loadChatLimitStatus`, remaining/disabled w `Chat` / `ChatPage`). _(Zrobione przy sekcjach 4–6 — źródło limitów zniknęło razem z Firebase.)_
- [x] Nie przenosić `limits` / `messageSends` do SQLite; usunąć analytics oparte o nie (`getUserUsageStats`, `AdminAnalyticsCard`). _(`/admin` to na razie placeholder do sekcji 7.)_
- [x] Zostawić streaming Grok + `api/ai/tools.ts`; persistence → tabela `chat_messages` (sekcja 6.1). _(Teraz `server/routes/grok.ts` + `server/tools.ts`.)_
- [x] Env: `XAI_API_KEY` w lokalnym `.env` (w kodzie jest tylko Grok, nie Gemini).

### 13.3 Narzędzia i kontekst

- [x] Narzędzia read-only przypięte do `personId` po stronie serwera: `get_profile`, `get_nutrition_summary`, `get_weight_trend`, `get_training_summary`, `get_notes`, `get_cycle_report` (+ istniejące `calculate_daily_calories`) — oraz `get_exercise_progress` i `search_exercises` (FTS5 od 13.7).
- [x] Blok faktów (profil + analityka 7/28 dni + surowe ~14 dni) zamiast wysyłania całego datasetu z klienta — `server/ai/context.ts` (+ aktywny plan, ostatnie treningi).
- [x] Prompt `chat`, odpowiedź w języku UI, `stopWhen` maks. 4 kroki (lokalnie; xAI 5).

### 13.8 Strojenie

- [x] Podpowiedź w prompcie czatu: przed zaproponowaniem ćwiczeń wywołać `search_exercises` i używać tylko zwróconych ćwiczeń z dokładnymi nazwami z biblioteki.
