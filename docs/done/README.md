# Zrobione — archiwum `todo.md`

Wszystkie odhaczone punkty z [`todo.md`](../../todo.md) (przepisanie na local-first SQLite, sekcje 0–12, oraz lokalny model AI, sekcja 13), przeniesione 11.11.2026 i podzielone według obszaru. Treść punktów bez zmian — numeracja sekcji (np. „13.4”) jak w dawnym `todo.md`, żeby dało się odnaleźć je w historii gita. Jak działa aplikacja teraz: [`docs/FEATURES.md`](../FEATURES.md).

| Plik | Obszar | Dawne sekcje |

| ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |

| [local-rewrite.md](./local-rewrite.md) | Przepisanie: gałąź, eksport i purge Firebase, usunięcie trenera, auth, Firebase, Vercel, stron SaaS, Capacitor, zasada „bez testów”, porządki docs / deps, kolejność, decyzje | 0–5, 9–11, 12 (bez wyglądu), „Kolejność”, „Do rozważenia” |

| [sqlite.md](./sqlite.md) | Model danych w SQLite, migracje, import z eksportu (profil, dziennik, kalendarz, notatki) | 6 |

| [people.md](./people.md) | Osoby, przełącznik aktywnej osoby, `/admin`, profil właściciela | 7 |

| [nutrition-goals.md](./nutrition-goals.md) | Cel kcal / makro z kalkulatora, % dni w celu, historia celu | 13.2 |

| [analytics-dashboard.md](./analytics-dashboard.md) | `server/analytics/`, endpointy analityki, karty na dashboardzie | 13.2 |

| [training.md](./training.md) | Log treningów, plany, RPE / RIR, wersje robocze, superserie / kombinacje, szybki zapis (Quick log) i jego źródło | 13.4, 13.8 |

| [exercise-library.md](./exercise-library.md) | Seed ćwiczeń (kalistenika + siłownia), FTS5, aliasy | 13.7 |

| [coach-notes.md](./coach-notes.md) | `docs/coach/*.md` w promptach | 13.7 |

| [ai-provider-local-model.md](./ai-provider-local-model.md) | Przełącznik xAI ⇄ Ollama, `qwen3.5:9b` na GPU, status / timeouty, jeden model lokalny | 13, 13.0, 13.1, 13.8 |

| [ai-chat.md](./ai-chat.md) | Czat: historia w SQLite, bez limitów, narzędzia, blok faktów, prompt | 8, 13.3, 13.8 |

| [reports.md](./reports.md) | Raporty AI (ocena, cykl, waga / kcal), język raportu, nazwy ćwiczeń `[[ ]]` | 13.3, 13.5 |

| [plan-adjustment.md](./plan-adjustment.md) | Korekta planu (structured output, diff, akceptacja), walidacja na `qwen3.5:9b` | 13.3, 13.6 |

| [system-page.md](./system-page.md) | Strona `/system` | 13.8 |

| [model-comparison.md](./model-comparison.md) | Skrypt `compare:models` i przebiegi porównania modeli | 13.8 |

| [setup-script.md](./setup-script.md) | `npm run setup:local` (`scripts/setup-local.ps1`) | 13.0 |

| [live-workout.md](./live-workout.md) | Prowadź trening (`/live`): stopery, przerwy, szybkie wpisywanie serii, zapis jako trening | — |

| [background-jobs.md](./background-jobs.md) | Generowanie AI i aktywny trening przetrwają zamknięcie karty (`ai_jobs`, `waitUntil`, keepalive draft) | — |

| [turso-local-dev.md](./turso-local-dev.md) | Lokalny `dev:all` na Turso; better-sqlite3 usunięte z runtime; jedyna różnica to przełącznik Ollama | — |
| [mobile-live-lists.md](./mobile-live-lists.md) | Lżejszy mobile, lista ćwiczeń na żywo (split / undo), blokada zakończenia, gęste listy planów i treningów | — |
| [perf-sync-and-polling.md](./perf-sync-and-polling.md) | Throttle syncu repliki Turso i polling jobów AI tylko gdy job jest aktywny | - |
| [local-drafts.md](./local-drafts.md) | Szkice (dziennik, notatki, edytory, trening na żywo) tylko w localStorage; serwer przy jawnym zapisie | - |
| [exercise-cache-outbox.md](./exercise-cache-outbox.md) | Biblioteka ćwiczeń w IndexedDB (ETag / delta, miękkie usuwanie) i kolejka zapisów offline (“czeka na sieć”) | - |
| [muscle-map-3d.md](./muscle-map-3d.md) | Mapa mięśni 3D (Écorché CC BY-SA 4.0), heatmapa z treningów, `muscles_primary` | - |
| [exercise-muscle-tags.md](./exercise-muscle-tags.md) | Tagi Główne / Pomocnicze, sprzęt osobno, filtr zbiorów na stronie ćwiczeń | - |

| [chat-training-plan.md](./chat-training-plan.md) | Czat układa plan treningowy z ostatnich treningów; zapis dopiero po kliknięciu w kartę | — |

| [dev-lan.md](./dev-lan.md) | Telefon w domowej sieci: Vite na LAN (proxy, bezpieczny kontekst, zapora) | — |

| [theme.md](./theme.md) | Restyling „Chalk & Iron” | 12 |

Kalendarz nie ma osobnego pliku: migracja i import wpisów są w [sqlite.md](./sqlite.md), usunięcie sesji trenera z kalendarza w [local-rewrite.md](./local-rewrite.md) (2.2), treningi w widoku dnia w [training.md](./training.md).
