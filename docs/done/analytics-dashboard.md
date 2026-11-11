# Analityka deterministyczna i karty na dashboardzie

> Zrobione — punkty przeniesione z [`todo.md`](../../todo.md) 11.11.2026 bez zmian treści (numeracja sekcji jak w dawnym `todo.md`). Aktualny opis działania: [`docs/FEATURES.md`](../FEATURES.md).

### 13.2 Analityka deterministyczna

- [x] `server/analytics/`: waga (średnia 7d, tempo kg/tydz.), kcal i makro (średnie, białko g/kg, adherence logowania), treningi (sesje/tydz. wg kategorii, przerwy), raport cyklu z porównaniem do poprzedniego.
- [x] Endpointy `GET /api/people/:personId/analytics/...` — `summary`, `exercises`, `cycle` (`?days=` lub `?from&to`).
- [x] Karty na dashboardzie (trend wagi, średnie makro, adherence, treningi/tydzień) + tabela progresu ćwiczeń; zakres 7 / 28 / 90 dni.
