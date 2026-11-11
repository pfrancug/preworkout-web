# Porównanie modeli (13.8)

> Zrobione — punkty przeniesione z [`todo.md`](../../todo.md) 11.11.2026 bez zmian treści (numeracja sekcji jak w dawnym `todo.md`). Aktualny opis działania: [`docs/FEATURES.md`](../FEATURES.md).

Wnioski i decyzje zebrane razem: [`docs/research/model-comparison.md`](../research/model-comparison.md).

### 13.8 Strojenie

- [x] Ręczne porównanie xAI vs `qwen3.5:9b` vs Bielik na kilku realnych scenariuszach (bez testów automatycznych); wybór domyślnego modelu, `num_ctx`, liczby kroków. _(11.11.2026, bez xAI (brak klucza), `data/model-comparison-2026-11-11-01-38.md`: domyślny `qwen3.5:9b` (fakty poprawne, dobry polski, czat 9-20 s, raporty 16-28 s, 1. token ~1 s), zapasowy `qwen3.5:4b-q4_K_M` (2x szybszy, ale myli liczby i miesza angielski), Bielik odpada (raporty po angielsku, przecieka rozumowanie, 25-77 s). Kontekst 8192, kroki czatu 4 (lokalnie wystarczają 1-2), raporty 1 krok z pre-fetchem. Korekta planu JSON nieprzetestowana — brak aktywnego planu.)_
- [x] Przygotowane do 13.8: `scripts/model-scenarios.json` (9 scenariuszy na realnych danych: czat PL/EN z narzędziami, 3 raporty, korekta planu + kryteria oceny) i `npm run compare:models -- --models a,b [--xai] [--only id]` → `data/model-comparison-*.md` (baza tylko do odczytu, czasy + odpowiedzi do ręcznej oceny). Uruchamia właściciel (ładuje modele na GPU).
- [x] Pierwszy przebieg 13.8 (11.11.2026, `data/model-comparison-2026-11-11-01-19.md`): qwen3.5 myśli przed odpowiedzią (9b: 80-115 s do 1. tokenu raportu) → `OLLAMA_REASONING_EFFORT=none` domyślnie (krótka odpowiedź ~2 s); Bielik pisze raporty po angielsku i dopowiada fakty; okno 28 dni bez danych → dodane scenariusze z danymi (luty-marzec 2026). Do powtórzenia z nowymi ustawieniami.
