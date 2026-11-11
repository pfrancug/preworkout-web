# Korekta planu przez AI

> Zrobione — punkty przeniesione z [`todo.md`](../../todo.md) 11.11.2026 bez zmian treści (numeracja sekcji jak w dawnym `todo.md`). Aktualny opis działania: [`docs/FEATURES.md`](../FEATURES.md).

### 13.3 Narzędzia i kontekst

- [x] Prompt `adjust_plan` + pre-fetch (z 13.6) — `plan_adjustment` w `prompts.ts`, fakty w `planAdjust.ts`.

### 13.6 Dostosowanie planu

- [x] Structured output (schemat zod) z propozycją zmian planu + uzasadnieniem — `proposalSchema` (JSON schema, refy D1/E1), rozwiązywanie na id + nazwy przez FTS5, `008_plan_proposals.sql`.
- [x] Widok różnic, akceptacja / odrzucenie przez trenera, zapis nowej wersji planu (model nic nie zapisuje sam) — `/plans/:planId/adjust`, zaznaczanie zmian, kontrola nieaktualnej propozycji (409), poprzednia wersja w `plan_before`.
- [x] Walidacja JSON korekty planu na `qwen3.5:9b` (11.11.2026, tymczasowa kopia bazy przez `SQLITE_PATH`, przykładowy plan kalisteniczny + 5 treningów, PL i EN; prawdziwa baza bez zmian): JSON zgodny ze schematem, wszystkie refy rozwiązane. Poprawki: fakty z `easier` / `harder` dla każdego ćwiczenia, odrzucanie drugiej zmiany tego samego ćwiczenia, „replace X na X” → `update` (lub pominięte bez zmian pól), reguły kierunku progresji w prompcie (górny zakres przy RPE ≤ 8 → progresja, RPE ≥ 9,5 → bez zmian, negatywy nigdy jako progresja), polecenia trenera mają pierwszeństwo (limit liczby zmian respektowany), uzasadnienia w języku odpowiedzi z angielskimi nazwami ćwiczeń.
