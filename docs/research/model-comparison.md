# Porównanie modeli lokalnych — wnioski (13.8)

> Ręczne porównanie na realnych danych właściciela, 11.11.2026, RTX 4070 Laptop 8 GB. Pełne odpowiedzi i czasy są w lokalnych plikach `data/model-comparison-*.md` (katalog `data/` jest poza gitem). Narzędzie: `npm run compare:models` ([`docs/setup.md`](../setup.md)), scenariusze w `scripts/model-scenarios.json`. Punkty z `todo.md`: [`docs/done/model-comparison.md`](../done/model-comparison.md).

## Porównywane modele

| Model                                        | Wynik                                                                                                                                              |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `qwen3.5:9b` (Q4_K_M, 6,6 GB)                | **Wybrany.** Fakty poprawne, dobry polski; czat 9–20 s, raporty 16–28 s, pierwszy token ~1 s; 100% GPU (5,6 GB) przy 8192                          |
| `qwen3.5:4b-q4_K_M` (3,3 GB)                 | Odrzucony: ok. 2× szybszy, ale myli liczby w raportach i miesza angielski z polskim                                                                |
| `SpeakLeash/bielik-11b-v3.0-instruct:Q4_K_M` | Odrzucony: raporty po angielsku mimo polskiego promptu, przecieka rozumowanie, dopowiada fakty, 25–77 s, nie mieści się w 8 GB (19% CPU / 81% GPU) |
| xAI Grok                                     | Nie porównany (brak klucza w trakcie testu); zostaje opcjonalnym providerem                                                                        |

## Wnioski, które ustawiły konfigurację

1. **Jeden model lokalny:** tylko `qwen3.5:9b`, bez modelu zapasowego (4b i Bielik odinstalowane, `OLLAMA_FALLBACK_MODEL` usunięte).
2. **Thinking wyłączone:** w pierwszym przebiegu (`data/model-comparison-2026-11-11-01-19.md`) qwen3.5 myślał 80–115 s przed pierwszym tokenem raportu → `OLLAMA_REASONING_EFFORT=none` domyślnie (krótka odpowiedź ~2 s). Można włączyć z powrotem (`low` / `medium` / `high` / `default`).
3. **Kontekst 8192** wystarcza (fakty liczy kod i podaje gotowe), większy nie mieści się w 8 GB.
4. **Flash attention + KV cache `q8_0`** są konieczne, żeby `qwen3.5:9b` przy 8192 był w 100% na GPU (bez nich 12% CPU / 88% GPU i kilka razy wolniej).
5. **Kroki:** czat do 4 kroków narzędzi (lokalnie zwykle wystarczają 1–2), raporty i korekta planu 1 krok z danymi pobranymi wcześniej przez kod (pre-fetch), szybki zapis 4 kroki (wyszukanie ćwiczeń, potem JSON).
6. **Okno danych:** scenariusze potrzebują okresów z danymi (28 dni bez wpisów dawało puste raporty) — dodane scenariusze z lutego–marca 2026.

## Walidacja zadań JSON na `qwen3.5:9b` (tymczasowe kopie bazy, prawdziwa baza bez zmian)

- **Korekta planu:** JSON zgodny ze schematem, wszystkie refy rozwiązane (PL i EN) po poprawkach promptu (kierunek progresji, łatwiejsze / trudniejsze warianty w faktach). Otwarte: raz zmniejszył zakres Dip przy RPE 8 na górze zakresu.
- **Szybki zapis:** przykład właściciela (data, czas 2:30 h, serie, przerwy, superseria, sesja czasowa, kombinacja „->”) poprawnie rozpisany w PL i EN, także z literówkami („chest to bar pulups”, „straigth bar dip”, „tuck front lver”); ok. 21–25 s na przebieg. „negative pull-over” nie ma odpowiednika w bibliotece (zostaje do wyboru ręcznie).
