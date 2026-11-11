# Skrypt `setup:local`

> Zrobione — punkty przeniesione z [`todo.md`](../../todo.md) 11.11.2026 bez zmian treści (numeracja sekcji jak w dawnym `todo.md`). Aktualny opis działania: [`docs/FEATURES.md`](../FEATURES.md).

### 13.0 Przygotowanie (właściciel)

- [x] Skrypt `scripts/setup-local.ps1` (`npm run setup:local`): npm install, `OLLAMA_CONTEXT_LENGTH` + restart Ollamy, kontrola / `-PullMissing` modeli, `.env` (modele, `-RemoveXaiKey` z kopią), kopia bazy, `-Warmup`, start `dev:all` i `-Open` /system — opis w `docs/setup.md`.
