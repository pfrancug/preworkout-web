# Lokalny model AI — co używamy

Lokalny `npm run dev:all` i produkcja na Vercel korzystają z **tej samej bazy Turso**. Jedyna różnica lokalnego środowiska to model AI: **lokalnie** można używać `qwen3.5:9b` przez Ollamę (`AI_PROVIDER=local` albo przełącznik w aplikacji), a opcjonalnie **xAI** Grok. Na Vercel (`VERCEL=1`) provider jest zawsze xAI — Ollama nie jest wywoływana. Zasada: liczby liczy **kod** (SQL/TS, deterministycznie), model tylko interpretuje gotowe fakty, pisze tekst albo zwraca JSON, który kod waliduje. Model niczego nie zapisuje sam — zapis robi kod, a zmiany planu i szybki zapis zatwierdza właściciel. Generowanie czatu i planu kończy się po stronie serwera nawet po zamknięciu karty (zadanie w `ai_jobs`, wiadomość / plan zapisane w bazie).

Instalacja i uruchomienie: [`setup.md`](./setup.md) (`npm run setup:local`). Research (sprzęt, przegląd Hugging Face, odrzucone modele): [`research/local-ai-research.md`](./research/local-ai-research.md). Wyniki porównania modeli: [`research/model-comparison.md`](./research/model-comparison.md).

## Model i ustawienia

| Co                | Wartość                                                                                                            |
| ----------------- | ------------------------------------------------------------------------------------------------------------------ |
| Runtime           | [Ollama](https://ollama.com), API zgodne z OpenAI (`OLLAMA_BASE_URL`, domyślnie `http://127.0.0.1:11434`)          |
| Model             | `qwen3.5:9b` (Q4_K_M, 6,6 GB; `OLLAMA_MODEL`) — jedyny model lokalny, bez modelu zapasowego i bez fallbacku na xAI |
| Kontekst          | `OLLAMA_CONTEXT_LENGTH=8192` (zmienna Ollamy, ustawiana przez `setup:local`)                                       |
| Flash attention   | `OLLAMA_FLASH_ATTENTION=1`                                                                                         |
| KV cache          | `OLLAMA_KV_CACHE_TYPE=q8_0` — z flash attention trzyma model w 100% na GPU (5,6 GB na 8 GB VRAM)                   |
| Thinking          | wyłączone: `OLLAMA_REASONING_EFFORT=none` (domyślnie; `low` / `medium` / `high` / `default` włącza)                |
| Limity czasu      | `OLLAMA_LOAD_TIMEOUT_MS` 90 s na załadowanie, `OLLAMA_IDLE_TIMEOUT_MS` 120 s ciszy w trakcie generowania           |
| xAI (opcjonalnie) | `XAI_API_KEY`, `XAI_MODEL` (domyślnie `grok-4.7`) przez `@ai-sdk/xai`                                              |

Wybór providera: przełącznik w czacie albo **Ustawienia → Preferencje → Asystent AI** (`app_preferences.aiProvider`). Gdy wybrany provider nie działa (brak klucza, Ollama nie działa, model niepobrany), aplikacja pokazuje powód — nie przełącza się sama. Stan modeli: strona **System** (`/system`) i `GET /api/ai/status`.

## Pipeline

```mermaid
flowchart LR
  UI["UI: czat / raporty / korekta planu / szybki zapis"] --> R["server/routes<br/>(ai, reports, proposals, quickLog)"]
  R --> P{"aiProvider"}
  P -->|local| O["Ollama /v1<br/>qwen3.5:9b"]
  P -->|xai| X["xAI Grok"]
  R --> F["Fakty z kodu<br/>server/analytics, prefetch, planFacts"]
  R --> K["Notatki trenera<br/>docs/coach/*.md"]
  O & X <-->|"narzędzia read-only<br/>(przypięte do osoby)"| T["server/ai/tools.ts"]
  O & X --> V["Walidacja<br/>(zod, refy, nazwy ćwiczeń)"]
  V --> S["Turso: chat_messages, ai_jobs,<br/>ai_reports, plan_proposals, drafts"]
  S --> A["Akceptacja właściciela<br/>(plan, szybki zapis)"]
```

Ustawienia zadań są w jednym rejestrze `server/ai/tasks.ts` (pokazywanym też na stronie System); każde zadanie używa aktywnego modelu wybranego providera.

| Zadanie             | Wyjście           | Narzędzia / kroki (lokalnie) | Temp. | Dane od kodu                                                                         | Zapis                                         |
| ------------------- | ----------------- | ---------------------------- | ----- | ------------------------------------------------------------------------------------ | --------------------------------------------- |
| `chat`              | strumień tekstu   | tak / 4                      | 0,6   | profil + cel, statystyki 7 / 28 dni, dziennik 14 dni, plan, 5 treningów              | `chat_messages`                               |
| `evaluate`          | strumień (raport) | nie / 1                      | 0,4   | statystyki vs poprzedni okres, progres ćwiczeń, treningi + realizacja planu, notatki | `ai_reports`                                  |
| `cycle_summary`     | strumień (raport) | nie / 1                      | 0,4   | cele planu vs najlepsze serie, raport cyklu, realizacja, notatki                     | `ai_reports`                                  |
| `nutrition_summary` | strumień (raport) | nie / 1                      | 0,4   | trend wagi, kcal / makro vs cel (±10%), średnie tygodniowe                           | `ai_reports`                                  |
| `plan_adjustment`   | JSON (zod)        | nie / 1                      | 0,2   | plan z krótkimi refami, progres, realizacja, kandydaci z biblioteki                  | `plan_proposals` → akceptacja                 |
| `quick_log`         | JSON (zod)        | tak (`search_exercises`) / 4 | 0,1   | dzisiejsza data; model sam wyszukuje każde ćwiczenie                                 | `workout_sources` + wersja robocza → przegląd |

**Narzędzia czatu** (read-only): `get_profile`, `get_weight_trend`, `get_nutrition_summary`, `get_training_summary`, `get_exercise_progress`, `get_notes`, `get_cycle_report`, `get_workout_log` (serie z notatkami), `get_coach_notes`, `search_exercises` (FTS5 + trigramy + aliasy), `calculate_daily_calories`.

**Nazwy ćwiczeń** zawsze po angielsku, jak w bazie; raporty i czat oznaczają je `[[Nazwa]]`, a UI rozwiązuje je (nazwa / alias / FTS5) na chip z opisem. Szczegóły kodu: [`FEATURES.md`](./FEATURES.md).

**Fine-tuning:** nie używamy (uzasadnienie w researchu).

## Licencje tego, czego używamy

| Co                                                                                                       | Do czego                                              | Licencja                                                               |
| -------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | ---------------------------------------------------------------------- |
| [Qwen3.5-9B](https://huggingface.co/Qwen/Qwen3.5-9B) (`qwen3.5:9b` w Ollamie)                            | model lokalny                                         | [Apache-2.0](https://huggingface.co/Qwen/Qwen3.5-9B/blob/main/LICENSE) |
| [Ollama](https://github.com/ollama/ollama)                                                               | runtime modelu                                        | MIT                                                                    |
| xAI Grok (`grok-4.7`)                                                                                    | opcjonalny provider w chmurze                         | usługa płatna, warunki xAI (nie jest pobierana ani dystrybuowana)      |
| [Martjn/calisthenics_exercises](https://huggingface.co/datasets/Martjn/calisthenics_exercises)           | seed biblioteki ćwiczeń (kalistenika)                 | Apache-2.0                                                             |
| [RafaelJaime/calisthenics_exercises](https://huggingface.co/datasets/RafaelJaime/calisthenics_exercises) | seed biblioteki ćwiczeń (kalistenika)                 | CC0-1.0                                                                |
| [yuhonas/free-exercise-db](https://github.com/yuhonas/free-exercise-db)                                  | seed biblioteki ćwiczeń (siłownia, mobilność, cardio) | Unlicense (public domain)                                              |

Licencje sprawdzone 11.11.2026 w źródłach (karty Hugging Face, licencja repozytorium na GitHubie). Linki do obrazków w danych ćwiczeń prowadzą do serwisów zewnętrznych na ich własnych licencjach ([`db/seeds/README.md`](../db/seeds/README.md)).

## Notatki trenera — źródła

[`docs/coach/`](./coach/README.md) to własne streszczenie metodyki (licencja projektu), podawane modelowi jako kontekst; cytowane prace są źródłami liczb, nie skopiowaną treścią:

- American College of Sports Medicine (2009). Progression models in resistance training for healthy adults. _Med Sci Sports Exerc_ 41(3):687–708.
- Schoenfeld B. J., Ogborn D., Krieger J. W. (2017). Dose-response relationship between weekly resistance training volume and increases in muscle mass. _J Sports Sci_ 35(11):1073–1082.
- Schoenfeld B. J. et al. (2021). Loading recommendations for muscle strength, hypertrophy, and local endurance: a re-examination of the repetition continuum. _Sports_ 9(2):32 (CC BY 4.0).
- Bell L. et al. (2023). Integrating deloading into strength and physique sports training programmes: an international Delphi consensus approach. _Sports Med Open_ 9:87 (CC BY 4.0).
- Morton R. W. et al. (2018). Protein supplementation and resistance training-induced gains in muscle mass and strength: systematic review and meta-analysis. _Br J Sports Med_ 52(6):376–384.
- Helms E. R., Aragon A. A., Fitschen P. J. (2014). Evidence-based recommendations for natural bodybuilding contest preparation: nutrition and supplementation. _J Int Soc Sports Nutr_ 11:20 (CC BY 4.0).
- Iraki J., Fitschen P., Espinar S., Helms E. (2019). Nutrition recommendations for bodybuilders in the off-season: a narrative review. _Sports_ 7(7):154 (CC BY 4.0).
