# Lokalny model AI — research i plan

Stan na 2026-11-10. Cel: obok xAI Grok dodać **lokalny model** (przełącznik w UI) do: (a) oceny wyników treningowych, (b) dostosowywania planów, (c) podsumowań cykli treningowych, (d) śledzenia wagi, kalorii i makro. xAI zostaje jedynym zewnętrznym źródłem (bez Gemini). Implementacja: sekcja 13 w [`todo.md`](../todo.md).

---

## 1. Sprzęt (PC właściciela)

| Element                      | Wynik                                                                                           |
| ---------------------------- | ----------------------------------------------------------------------------------------------- |
| GPU                          | NVIDIA GeForce RTX 4070 Laptop GPU, **8 GB VRAM** (8188 MiB), sterownik 621.14                  |
| VRAM zajęte w chwili pomiaru | ~5,2 GB (gry / Chrome / Electron w tle)                                                         |
| RAM                          | 32 GB (31,7 GB)                                                                                 |
| CPU                          | AMD Ryzen 7 7435HS, 8 rdzeni / 16 wątków                                                        |
| Dysk                         | C: 188,8 GB wolne                                                                               |
| System                       | Windows 11 Pro                                                                                  |
| Ollama                       | **zainstalowana** (v0.40.13), w chwili sprawdzania nie działała (`ollama serve` nieuruchomione) |
| Modele w Ollama (18 GB)      | `gemma4:e4b`, `qwen2.5vl:7b`, `SpeakLeash/bielik-11b-v2.3-instruct:Q4_K_M`                      |
| LM Studio                    | tylko pusty katalog w `AppData\Local\Programs\LM Studio` (brak exe i modeli)                    |
| llama.cpp                    | brak                                                                                            |

**Wniosek:** realny budżet to modele **≤ ~7 GB** w Q4 z kontekstem 8–16K. Przy 8 GB VRAM model zmieści się w całości na GPU tylko wtedy, gdy nic ciężkiego nie trzyma VRAM (gry). W przeciwnym razie Ollama część warstw przeniesie na CPU/RAM (32 GB wystarczy, ale będzie kilka razy wolniej). Sprawdzać `ollama ps` → `100% GPU`.

---

## 2. Hugging Face — „calisthenics” i pokrewne

Dane z HF API (`/api/models?search=calisthenics&full=true`, `/api/datasets?search=…`) i kart modeli, 2026-11-10.

### Modele „calisthenics” (5 wyników)

| Repo                                                                                                                                                                                 | Co to jest                                                     | Rozmiar / baza                           | Licencja             | Pobrania / ♥ | Aktualizacja | Werdykt                                                                                                                       |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------- | ---------------------------------------- | -------------------- | ------------ | ------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| [dChicago/calisthenics-v1-mini](https://huggingface.co/dChicago/calisthenics-v1-mini)                                                                                                | Adapter LoRA (PEFT) + GGUF q4_k_m                              | **DialoGPT-medium** (~355M, GPT-2, 2019) | brak                 | 25 / 0       | 2025-07-19   | ❌ Zabawka: pusta karta, brak danych treningowych i ewaluacji, baza bez instrukcji / tool calling, tylko EN.                  |
| [PeytonT/calisthenics-pose-completion-v4](https://huggingface.co/PeytonT/calisthenics-pose-completion-v4)                                                                            | ONNX: detekcja osoby + estymacja pozy (planche) w przeglądarce | ~75 MB, YOLOX + RTMW                     | other (Apache + SAM) | 0 / 0        | 2026-09-21   | ⚪ Solidnie opisany, ale to **computer vision** (wideo), nie nasze zadania. Ewentualnie w przyszłości: analiza nagrań skilli. |
| [PeytonT/calisthenics-humanoid-decoder-v1](https://huggingface.co/PeytonT/calisthenics-humanoid-decoder-v1) / [-v2](https://huggingface.co/PeytonT/calisthenics-humanoid-decoder-v2) | Dekoder landmarki → siatka 3D (wizualizacja)                   | ~283 KB                                  | SAM license          | 0 / 0        | 2026-09-21   | ⚪ Wizualizacja pozy, nieprzydatne.                                                                                           |
| [PeytonT/calisthenics-articulated-pose-v1](https://huggingface.co/PeytonT/calisthenics-articulated-pose-v1)                                                                          | Poza / wizualizacja                                            | —                                        | other                | 0 / 0        | 2026-09-22   | ⚪ j.w.                                                                                                                       |

### Datasety „calisthenics” (2 wyniki)

| Repo                                                                                                     | Zawartość                                                                                                                                                                          | Licencja   | Pobrania / ♥ | Aktualizacja | Werdykt                                                                                                                                                                    |
| -------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------------ | ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Martjn/calisthenics_exercises](https://huggingface.co/datasets/Martjn/calisthenics_exercises)           | **170 ćwiczeń**, każde z 3 progresjami (beginner → advanced), kategoria, mięśnie, opis, linki do obrazków (wger, free-exercise-db); `exercises.jsonl` + gotowy `system_prompt.txt` | Apache-2.0 | 142 / 0      | 2026-03-11   | ✅ **Najbardziej przydatny** — jako baza wiedzy (RAG / wyszukiwarka progresji), nie do fine-tuningu. Poziomy trudności wyprowadzone z nazw — do weryfikacji przez trenera. |
| [RafaelJaime/calisthenics_exercises](https://huggingface.co/datasets/RafaelJaime/calisthenics_exercises) | **104 ćwiczenia** (CSV): nazwa, opis, grupy mięśni, rodzina (np. Front Lever Row, Human Flag), sprzęt, kategoria                                                                   | CC0-1.0    | 46 / 4       | 2025-01-09   | ✅ Uzupełnienie (dobre zaawansowane skille: FL, flaga, tuck variations). Metadane karty zawyżone (`10K<n<100K`, w praktyce 104 wiersze).                                   |

### Pokrewne wyszukiwania (fitness, workout, exercise, nutrition, bodyweight, personal-trainer, gym)

| Repo                                                                                                                                                                                                                                                                                                                                                                         | Co to jest                                                               | Werdykt                                                                                               |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| [Kaynester/Llama-3.2-3B-Instruct-…-JSON-workout-gguf](https://huggingface.co/Kaynester/Llama-3.2-3B-Instruct-bnb-4bit-JSON-workout-gguf)                                                                                                                                                                                                                                     | Llama 3.2 3B dostrojona do planów w JSON                                 | ❌ Brak karty/ewaluacji; ogólny model 4–9B zrobi to lepiej z JSON schema.                             |
| [Sohail56789/qwen2.5-fitness-lora](https://huggingface.co/Sohail56789/qwen2.5-fitness-lora), [OrDora/coachtwin-workout-lora](https://huggingface.co/OrDora/coachtwin-workout-lora), [M0STAFAz/fitness-nutrition-assistant](https://huggingface.co/M0STAFAz/fitness-nutrition-assistant), [chenhaodev/diet-nutrition-qa](https://huggingface.co/chenhaodev/diet-nutrition-qa) | LoRA na Qwen 0.5–1.7B                                                    | ❌ Bardzo małe bazy, brak ewaluacji, tylko EN.                                                        |
| [RichardErkhov/…TinyLlama-Fitness-Instructor-gguf](https://huggingface.co/RichardErkhov/AdityaLavaniya_-_TinyLlama-Fitness-Instructor-gguf), [Lukamac/PlayPart-AI-Personal-Trainer](https://huggingface.co/Lukamac/PlayPart-AI-Personal-Trainer) (GPT-2)                                                                                                                     | Stare małe fine-tune'y                                                   | ❌ Zabawki.                                                                                           |
| [mradermacher/Llama-3.X-Workout-70B-GGUF](https://huggingface.co/mradermacher/Llama-3.X-Workout-70B-GGUF)                                                                                                                                                                                                                                                                    | Merge 70B (roleplay, nazwa myląca)                                       | ❌ Nie fitness, za duży na 8 GB.                                                                      |
| [mradermacher/Qwen3_4B_healthcare_exercise_model-i1-GGUF](https://huggingface.co/mradermacher/Qwen3_4B_healthcare_exercise_model-i1-GGUF)                                                                                                                                                                                                                                    | Qwen3 4B, „healthcare exercise”                                          | ⚪ Bez opisu danych; brak powodu, by wybrać zamiast bazowego Qwen 3.5.                                |
| [prithivMLmods/Gym-Workout-Classifier-SigLIP2](https://huggingface.co/prithivMLmods/Gym-Workout-Classifier-SigLIP2)                                                                                                                                                                                                                                                          | Klasyfikacja ćwiczeń ze zdjęć                                            | ⚪ Vision, poza zakresem.                                                                             |
| [RepDB/exercise-dataset](https://huggingface.co/datasets/RepDB/exercise-dataset)                                                                                                                                                                                                                                                                                             | 701 ćwiczeń (EN/DE/ES), mięśnie, sprzęt, **MET**, instrukcje, ilustracje | ⚪ Głównie siłownia; licencja „repdb-free” (z atrybucją). Ewentualnie MET do szacowania wydatku kcal. |
| [OrDora/coachtwin-workouts](https://huggingface.co/datasets/OrDora/coachtwin-workouts)                                                                                                                                                                                                                                                                                       | 10 393 **syntetyczne** plany z Qwen2.5 0.5B/1.5B                         | ❌ Niska jakość źródła — nie trenować na tym.                                                         |
| [webbrain-one/gym-exercises](https://huggingface.co/datasets/webbrain-one/gym-exercises)                                                                                                                                                                                                                                                                                     | Wideo ćwiczeń                                                            | ❌ Licencja prywatna.                                                                                 |

**Werdykt HF:** nie ma żadnego wartościowego modelu językowego „calisthenics/fitness” — wszystkie to małe lub stare fine-tune'y bez ewaluacji, a modele PeytonT to computer vision. Wartość mają tylko dwa małe datasety ćwiczeń z progresjami (**Martjn** Apache-2.0, **RafaelJaime** CC0) — jako **baza wiedzy**. Najlepsze źródło wiedzy to i tak metodyka samego trenera (certyfikowany trener kalisteniki) spisana w plikach w repo.

### Anatomia i ogólna siłownia (wyszukiwanie 2026-11-10, pod rozszerzenie o siłownię)

| Źródło                                                                                                                                                                                                                               | Co zawiera                                                                                                                              | Licencja                                           | Ocena                                                                                                                                     |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| [yuhonas/free-exercise-db](https://github.com/yuhonas/free-exercise-db) (kopia na HF: [sirnino/bodybuilding-exercises](https://huggingface.co/datasets/sirnino/bodybuilding-exercises))                                              | ~873 ćwiczenia: mięśnie główne/pomocnicze, poziom, mechanika (compound/isolation), siła (push/pull/static), sprzęt, instrukcje, zdjęcia | public domain                                      | ✅ Pierwszy kandydat na seed `modality = 'gym'` (`measurement = 'reps_weight'`); te same linki `free-exercise-db` są już w danych Martjn. |
| [RepDB/exercise-dataset](https://huggingface.co/datasets/RepDB/exercise-dataset)                                                                                                                                                     | 701 ćwiczeń, mięśnie, sprzęt, MET, instrukcje EN/DE/ES, ilustracje mięśni                                                               | własna (atrybucja, bez redystrybucji jako dataset) | ⚪ Tylko MET / jako referencja; nie commitować do repo.                                                                                   |
| [natzx94/exercise-api](https://huggingface.co/datasets/natzx94/exercise-api)                                                                                                                                                         | 104 ćwiczenia ES/EN, mapy mięśni (z `react-native-body-highlighter`, MIT)                                                               | „other” (© autor)                                  | ⚪ Pomysł na wizualizację mięśni — raczej sama biblioteka MIT niż dataset.                                                                |
| [onurSakar/GYM-Exercise](https://huggingface.co/datasets/onurSakar/GYM-Exercise)                                                                                                                                                     | 1,66 tys. par instrukcja → opis ćwiczenia                                                                                               | brak                                               | ❌ Brak licencji, opisy generowane.                                                                                                       |
| [arun-ghontale/sokratic-anatomy-corpus](https://huggingface.co/datasets/arun-ghontale/sokratic-anatomy-corpus)                                                                                                                       | OpenStax _Anatomy & Physiology 2e_ pocięte pod RAG                                                                                      | CC-BY-4.0                                          | ⚪ Jedyne sensowne źródło anatomii do RAG (po EN); na później.                                                                            |
| [ekplatebiryani/human_anatomy_qa_with_difficulty](https://huggingface.co/datasets/ekplatebiryani/human_anatomy_qa_with_difficulty), [openlifescienceai/mmlu_anatomy](https://huggingface.co/datasets/openlifescienceai/mmlu_anatomy) | Pytania testowe z anatomii                                                                                                              | MIT / —                                            | ⚪ Najwyżej do ręcznego sprawdzenia modelu, nie do treningu.                                                                              |
| [codepawl/ct-anatomy-glb](https://huggingface.co/datasets/codepawl/ct-anatomy-glb)                                                                                                                                                   | Modele 3D anatomii z CT                                                                                                                 | CC-BY-4.0                                          | ❌ Poza zakresem.                                                                                                                         |

**Modele:** na HF „fitness” to wciąż małe fine-tune'y (TinyLlama, Qwen2.5 0.5–1.5B, Llama 3.2 1B) bez ewaluacji; [flywheel-ai/fitness](https://huggingface.co/flywheel-ai/fitness) bazuje na Qwen3.6-35B-A3B — za duży na 8 GB VRAM. Embedding [kokojake/modernbert-embed-base-fitness-health-matryoshka](https://huggingface.co/kokojake/modernbert-embed-base-fitness-health-matryoshka) ewentualnie, gdy RAG dostanie wektory. **Ollama:** brak oficjalnego modelu fitness/anatomii; społecznościowe (`goosedev/luna`) bez opisu treningu i ewaluacji. Z medycznych `medgemma:4b` (Gemma 3, mieści się w 8 GB) zna anatomię, ale to model medyczny — nie zastąpi `qwen3.5:9b` w roli trenera; `meditron` / `medllama2` są przestarzałe.

**Werdykt:** dla siłowni importować `free-exercise-db` (public domain) tym samym skryptem co kalistenikę (`db/seeds/build_exercises.py` + nowa migracja), anatomię trzymać w polach `muscles` ćwiczeń + ewentualnie RAG z OpenStax. Nowego modelu nie dodawać.

---

## 3. Rekomendacja modeli (Ollama, OpenAI-compatible API)

Tagi i rozmiary z ollama.com, 2026-11-10. Wszystkie wymienione: licencja Apache-2.0.

| Rola                | Model (tag Ollama)                           | Rozmiar    | Kontekst                           | Dlaczego                                                                                                                                                                                                   |
| ------------------- | -------------------------------------------- | ---------- | ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Główny**          | `qwen3.5:9b-q4_K_M` (= `qwen3.5:9b`)         | 6,6 GB     | 256K (używać `num_ctx` 8192–16384) | Najlepszy model w klasie 8 GB: tools + thinking, rozumowanie na danych liczbowych, dobry JSON / structured output, wielojęzyczny (PL OK). Mieści się w 8 GB VRAM, gdy GPU jest wolne.                      |
| ~~Lekki fallback~~  | `qwen3.5:4b-q4_K_M`                          | 3,3 GB     | 256K                               | Ta sama rodzina i ten sam format tool calling; mieści się na GPU nawet przy grze w tle; szybki do krótkich komentarzy.                                                                                     |
| Opcja PL (narracja) | `SpeakLeash/bielik-11b-v3.0-instruct:Q4_K_M` | 6,7 GB     | 32K                                | Najlepsza polszczyzna (polski model SpeakLeash), tag `tools`. Do sprawdzenia A/B dla podsumowań po polsku; tool calling słabiej sprawdzony niż w Qwen. Zainstalowany v2.3 jest starszy i bez tagu `tools`. |
| Już zainstalowany   | `gemma4:e4b`                                 | 6,6–9,5 GB | 128K                               | Działa jako alternatywa (tools, thinking), ale zajmuje więcej VRAM niż Qwen 9B przy słabszym rozumowaniu.                                                                                                  |
| Opcjonalnie (RAG)   | `qwen3-embedding:0.6b`                       | <1 GB      | —                                  | Tylko jeśli FTS5 nie wystarczy (przy ~270 ćwiczeniach raczej wystarczy).                                                                                                                                   |

Za duże na tę kartę: `qwen3.8:27b` (18 GB), `gemma4:26b`/`31b` (16–20 GB); `gemma4:12b` (7,7–8 GB) — za ciasno z kontekstem. `qwen2.5vl:7b` (zainstalowany) jest modelem vision — niepotrzebny.

**Decyzja (11.11.2026, po 13.8):** zostaje tylko `qwen3.5:9b` (`ollama pull qwen3.5:9b`). Bez modelu zapasowego: `qwen3.5:4b-q4_K_M` mylił liczby w raportach, Bielik 11B pisał raporty po angielsku i nie mieści się w 8 GB — oba odinstalowane (wyniki: `data/model-comparison-2026-11-11-01-38.md`).

---

## 4. Pipeline

**Zasada:** liczby liczy **kod** (SQL/TS, deterministycznie, sprawdzalnie), LLM tylko **interpretuje** gotowe fakty i pisze narrację / proponuje zmiany. Model nigdy nie liczy średnich ani trendów „w głowie” i nie dostaje surowego dumpa całego dziennika.

```mermaid
flowchart LR
  UI["UI: czat / raporty<br/>przełącznik xAI ⇄ lokalny"] -->|"POST /api/people/:id/ai/chat<br/>{task, messages, lang}"| R["server/ai/route"]
  R --> P{"app_preferences.aiProvider"}
  P -->|xai| X["@ai-sdk/xai<br/>grok-4-1-fast-reasoning"]
  P -->|local| O["Ollama /v1<br/>OLLAMA_MODEL"]
  R --> C["Kontekst: profil + blok faktów<br/>(ostatnie 7/28 dni)"]
  C --> A["server/analytics<br/>(SQL/TS, deterministyczne)"]
  X & O <-->|"tool calls (read-only,<br/>przypięte do personId)"| T["Narzędzia"]
  T --> A
  T --> K["Baza wiedzy<br/>exercise_library (FTS5)<br/>+ docs/coach/*.md"]
  A --> DB[("SQLite<br/>diary, calendar, notes,<br/>workout_logs, plans")]
  K --> DB
  X & O --> OUT["Strumień SSE: narracja<br/>lub JSON (zod) propozycji planu"]
  OUT -->|"zapis po akceptacji"| DB
```

### Co robi kod (deterministycznie) — `server/analytics/`

- **Waga:** średnia krocząca 7 dni, tempo kg/tydzień (regresja liniowa z 14/28 dni), min/max, zmiana vs poprzedni okres.
- **Kalorie i makro:** średnie dzienne kcal/B/W/T, białko g/kg masy ciała, porównanie z celem z kalkulatora (TDEE − deficyt), % dni w przedziale ±10% celu, liczba dni z wpisem (adherence logowania).
- **Treningi:** liczba sesji na tydzień wg kategorii (Workout, Personal Training, Handstand, Run…), serie dni, przerwy > N dni, czas trwania z `time`–`time_end`.
- **Cykl** (zakres dat, np. 4–8 tygodni): wszystko powyżej + porównanie z poprzednim cyklem; po fazie 13.4 także progres ćwiczeń (max powtórzenia / czas utrzymania / obciążenie, objętość).

### Co robi LLM

- **(a) Ocena wyników:** narracja na podstawie raportu cyklu/tygodnia — co poszło dobrze, stagnacja, ryzyka (np. spadek wagi > 1%/tydz. przy niskim białku).
- **(b) Dostosowanie planu:** `generateObject` / structured output z **schematem zod** (ćwiczenie, serie, powtórzenia/czas, progresja, uzasadnienie) → widok różnic → **akceptacja przez trenera** → zapis. Model niczego nie zapisuje sam.
- **(c) Podsumowanie cyklu:** tekst zapisywany w `ai_reports` (z wersją modelu i providerem), do ponownego wyświetlenia.
- **(d) Śledzenie wagi / kcal / makro:** liczby i wykresy wyłącznie z kodu (karty na dashboardzie); LLM opcjonalnie dodaje 2–3 zdania komentarza.

### Narzędzia (tool calling)

Rozszerzenie istniejącego `server/tools.ts` (`calculate_daily_calories` zostaje). Wszystkie narzędzia **tylko do odczytu** i **przypięte po stronie serwera do `personId` z URL** — model nie podaje id osoby, więc nie może sięgnąć do danych innej osoby.

| Narzędzie                                   | Zwraca                                                 |
| ------------------------------------------- | ------------------------------------------------------ |
| `get_profile`                               | wiek, wzrost, płeć, cel kcal                           |
| `get_nutrition_summary(from, to)`           | średnie, adherence, białko g/kg                        |
| `get_weight_trend(from, to)`                | średnia 7d, tempo kg/tydz.                             |
| `get_training_summary(from, to, category?)` | sesje wg kategorii, przerwy, (później) progres ćwiczeń |
| `get_notes(from, to)`                       | notatki z kalendarza (skrócone)                        |
| `get_cycle_report(from, to)`                | pełny raport cyklu + porównanie z poprzednim           |
| `search_exercises(query, level?)`           | progresje z bazy wiedzy                                |
| `calculate_daily_calories`                  | istniejące                                             |

Te same narzędzia działają dla xAI i Ollamy (AI SDK, jeden kod). Dla modeli 4–9B: maks. 3–4 kroki (`stopWhen: stepCountIs(4)`), krótkie opisy narzędzi, a dla zadań raportowych **pre-fetch** (serwer sam woła `get_cycle_report` i wkłada wynik do promptu) zamiast liczyć na to, że mały model wywoła narzędzie.

### Kontekst i prompty

- System prompt per zadanie (`chat`, `evaluate`, `adjust_plan`, `cycle_summary`), po angielsku, z instrukcją „odpowiadaj w języku {pl|en}” wg języka UI.
- Blok faktów: profil + zwięzły JSON z analityki (7 i 28 dni) zamiast całego dziennika; surowe wiersze tylko dla ostatnich ~14 dni. Budżet ~4–6K tokenów, `num_ctx` 8192–16384.
- Historia czatu jak dziś (`chat_messages` per osoba) + istniejące streszczanie starszych wiadomości.

### Baza wiedzy (RAG)

- Import Martjn (170) + RafaelJaime (104) do tabeli `exercise_library` (deduplikacja po nazwie, źródło + licencja w kolumnie), wyszukiwanie **SQLite FTS5** — bez wektorów na start.
- Metodyka trenera w `docs/coach/*.md` (progresje, zasady deloadu, kryteria przejścia do kolejnego poziomu) — wczytywana do promptu wg zadania. To ma większą wartość niż jakikolwiek dataset z HF.

### Fine-tuning

**Nie na start.** Datasety z HF są małe (≤ 170 rekordów, katalogi ćwiczeń, nie dialogi trenerskie) albo syntetyczne z modeli 0.5–1.5B. Fine-tune 9B na laptopie z 8 GB VRAM jest niepraktyczny, a gotowe fine-tune'y z HF są słabsze od bazowego Qwen 3.5. Ewentualnie później: LoRA na **własnych** zaakceptowanych raportach / poprawkach trenera (po kilkuset przykładach), na wynajętym GPU.

### Przełącznik providera

- Ustawienie globalne `app_preferences.aiProvider = 'xai' | 'local'` (domyślnie `xai`), UI: przełącznik w nagłówku czatu + w Preferencjach.
- Serwer: `server/ai/provider.ts` → `createXai({ apiKey })` albo `createOpenAICompatible({ baseURL: OLLAMA_BASE_URL + '/v1' })` z `@ai-sdk/openai-compatible` i modelem `OLLAMA_MODEL`.
- Env: `OLLAMA_BASE_URL` (domyślnie `http://127.0.0.1:11434`), `OLLAMA_MODEL` (domyślnie `qwen3.5:9b`). Bez modelu zapasowego (`OLLAMA_FALLBACK_MODEL` usunięty 11.11.2026); kontekst ustawia Ollama (`OLLAMA_CONTEXT_LENGTH=8192`).
- `GET /api/ai/status` → dostępność xAI (jest klucz) i Ollamy (`/api/tags`, czy model pobrany); UI wyłącza opcję z podpowiedzią, gdy niedostępna. Brak automatycznego przełączania na xAI (dane mają zostać lokalnie, jeśli tak wybrano).
- W odpowiedzi/raporcie zapisywać provider + model.
- **Zrobione (2026-11-11):** `num_ctx` nie da się ustawić przez API zgodne z OpenAI — kontekst ustawia się po stronie Ollamy (`OLLAMA_CONTEXT_LENGTH=8192`), więc `OLLAMA_NUM_CTX` w aplikacji odpada.

---

## 5. Fazy wdrożenia

1. **13.1 Provider + przełącznik:** abstrakcja providera, `/api/ai/status`, `aiProvider` w preferencjach, przełącznik w UI, env Ollamy, i18n PL/EN, docs. Czat działa na obu providerach.
2. **13.2 Analityka deterministyczna:** `server/analytics/` + endpointy + karty na dashboardzie (trend wagi, średnie makro, adherence, treningi/tydzień).
3. **13.3 Narzędzia i kontekst:** narzędzia read-only przypięte do osoby, blok faktów zamiast wysyłania surowego datasetu, prompty per zadanie.
4. **13.4 Ustrukturyzowane dane treningowe:** tabele `workout_logs` (ćwiczenie, serie, powtórzenia / czas utrzymania, obciążenie, RPE, notatka) i `training_plans` (+ pozycje planu, cykle z datami), UI do logowania i edycji planu. Bez tego (a) i (b) opierają się tylko na kategoriach i notatkach.
5. **13.5 Raporty:** podsumowanie cyklu i ocena wyników (`ai_reports`), widok raportów per osoba.
6. **13.6 Dostosowanie planu:** structured output (zod) → diff → akceptacja/odrzucenie → zapis nowej wersji planu.
7. **13.7 Baza wiedzy:** import 2 datasetów do `exercise_library` + FTS5 + `search_exercises`; `docs/coach/*.md` z metodyką trenera.
8. **13.8 Strojenie:** ręczne porównanie xAI vs Qwen 9B vs Bielik na kilku realnych scenariuszach (bez testów automatycznych), wybór domyślnego modelu lokalnego, `num_ctx`, liczba kroków.
