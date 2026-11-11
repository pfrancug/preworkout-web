# Cele kcal / makro i ich historia (dziennik, kalkulator)

> Zrobione — punkty przeniesione z [`todo.md`](../../todo.md) 11.11.2026 bez zmian treści (numeracja sekcji jak w dawnym `todo.md`). Aktualny opis działania: [`docs/FEATURES.md`](../FEATURES.md).

### 13.2 Analityka deterministyczna

- [x] % dni w ±10% celu kcal (i makro) — cel dzienny osoby w `nutrition_goals` (`005_nutrition_goals.sql`), zapis z Kalkulatora, `GET/PUT /goals`, karta na dashboardzie, `get_profile` / `get_nutrition_summary`.
- [x] Historia celu — `010_nutrition_goal_history.sql`, wersja na dzień przy każdym zapisie, % dni w celu liczony względem celu obowiązującego danego dnia, `GET /goals/history`, lista w Kalkulatorze.
