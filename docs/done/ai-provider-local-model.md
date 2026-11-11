# Provider AI: xAI ⇄ lokalny model (Ollama, qwen3.5:9b)

> Zrobione — punkty przeniesione z [`todo.md`](../../todo.md) 11.11.2026 bez zmian treści (numeracja sekcji jak w dawnym `todo.md`). Aktualny opis działania: [`docs/FEATURES.md`](../FEATURES.md).

## 13. Lokalny model AI (przełącznik xAI ⇄ lokalny)

**Decyzja właściciela:** obok xAI Grok (jedyne zewnętrzne źródło, bez Gemini) lokalny model przez Ollamę do: oceny wyników treningowych, dostosowywania planów, podsumowań cykli, śledzenia wagi / kcal / makro. Research, wybór modeli i pipeline: [`docs/LOCAL-AI.md`](../LOCAL-AI.md). Liczby liczy kod, LLM tylko interpretuje.

### 13.0 Przygotowanie (właściciel)

- [x] `ollama pull qwen3.5:9b` (główny) i `ollama pull qwen3.5:4b-q4_K_M` (fallback); opcjonalnie `SpeakLeash/bielik-11b-v3.0-instruct:Q4_K_M` do porównania PL. _(Wszystkie trzy w `ollama list`, 11.11.2026.)_ **Zmiana 11.11.2026:** zostaje tylko `qwen3.5:9b`; 4b i Bielik odinstalowane po 13.8.
- [x] Ollama uruchomiona (`ollama serve` / autostart), `ollama ps` pokazuje `100% GPU` przy `num_ctx` 8192. _(11.11.2026, RTX 4070 Laptop 8 GB: `qwen3.5:9b` 100% GPU / 5,6 GB dopiero z `OLLAMA_FLASH_ATTENTION=1` + `OLLAMA_KV_CACHE_TYPE=q8_0` (bez nich 12%/88% CPU/GPU) — ustawia to `setup:local`; `4b` 100% GPU / 3,4 GB; Bielik 11B nie mieści się (19%/81%).)_

### 13.1 Provider + przełącznik

- [x] `server/ai/provider.ts`: `xai` (`@ai-sdk/xai`) / `local` (`@ai-sdk/openai-compatible`, `OLLAMA_BASE_URL` + `/v1`, `OLLAMA_MODEL`; `OLLAMA_FALLBACK_MODEL` usunięty 11.11.2026 — jeden model lokalny). `OLLAMA_NUM_CTX` odpada — kontekst ustawia Ollama (`OLLAMA_CONTEXT_LENGTH`), API zgodne z OpenAI go nie przyjmuje.
- [x] Ogólny endpoint `POST /api/people/:personId/ai/chat` (SSE jak dziś); `/api/ai/grok` usunięty.
- [x] `GET /api/ai/status` — dostępność xAI (klucz) i Ollamy (`/api/tags`, czy model pobrany).
- [x] `aiProvider: 'xai' | 'local'` w `app_preferences` (globalnie; dopóki nie wybrany: `local` gdy Ollama działa i model jest pobrany, inaczej `xai` gdy jest `XAI_API_KEY`, inaczej `local`).
- [x] Przełącznik w nagłówku czatu + w Preferencjach; wyłączona opcja z podpowiedzią, gdy provider niedostępny; bez automatycznego fallbacku na xAI.
- [x] Zapisywać provider + model przy odpowiedziach / raportach. — odpowiedzi czatu (`004_chat_provider.sql`); raporty dojdą w 13.5.
- [x] i18n PL+EN, `.env.example`, `docs/setup.md`, `docs/FEATURES.md`.
- [x] Szybka kontrola Ollamy zamiast 5-min timeoutu: `/api/ps` + jawne ładowanie modelu z limitem (`OLLAMA_LOAD_TIMEOUT_MS`, błędy `ollama_load_failed` / `ollama_load_timeout`), watchdog ciszy w trakcie generowania (`OLLAMA_IDLE_TIMEOUT_MS`, `ollama_timeout`), zdarzenie SSE „ładowanie modelu”, `POST /api/ai/warmup`.

### 13.8 Strojenie

- [x] Tylko jeden model lokalny (decyzja właściciela 11.11.2026): usunięte `OLLAMA_FALLBACK_MODEL` (`.env` z kopią, `.env.example`, `provider.ts`, `/api/ai/status`, strona System — tylko główny + ogólnie „inne pobrane”), `-FallbackModel` / `-ExtraModels` w `setup:local` (skrypt usuwa starą linię z `.env`), przykłady w `compare:models` i dokumentacji; `qwen3.5:4b-q4_K_M` i Bielik v3 odinstalowane (`ollama rm`).
