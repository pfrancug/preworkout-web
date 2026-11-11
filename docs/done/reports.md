# Raporty AI

> Zrobione — punkty przeniesione z [`todo.md`](../../todo.md) 11.11.2026 bez zmian treści (numeracja sekcji jak w dawnym `todo.md`). Aktualny opis działania: [`docs/FEATURES.md`](../FEATURES.md).

### 13.3 Narzędzia i kontekst

- [x] Prompty `evaluate`, `cycle_summary`, `nutrition_summary` + pre-fetch danych dla zadań raportowych (`server/ai/prompts.ts`, `prefetch.ts`, rejestr zadań `tasks.ts`).

### 13.5 Raporty (ocena wyników, podsumowanie cyklu)

- [x] Tabela `ai_reports` (osoba, typ, zakres dat, provider, model, treść, data) — `007_ai_reports.sql` (+ `lang`, `focus`, `facts` JSON).
- [x] Generowanie oceny tygodnia / cyklu i podsumowania cyklu; widok listy raportów per osoba — `/reports`: ocena wyników, podsumowanie cyklu (zakres z aktywnego planu), waga / kcal / makro; SSE, zapis, lista, usuwanie.
- [x] Raporty w języku interfejsu (PL / EN) łącznie z nagłówkami i nagłówkami tabel (nagłówki podawane modelowi w danym języku); nazwy ćwiczeń zawsze po angielsku jak w bazie, oznaczane `[[Nazwa]]` i rozwiązywane w UI (dokładna nazwa / alias, potem FTS5 z kontrolą podobieństwa; nierozpoznane = zwykły tekst) jako wyróżniony chip z podpowiedzią (kategoria, rodzaj, poziom, mięśnie, sprzęt, łatwiejsze / trudniejsze, opis) — także w czacie (`ExerciseMarkdown`, `useExerciseRefs`, `src/lib/exerciseRefs.ts`).
