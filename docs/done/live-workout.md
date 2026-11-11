# Prowadź trening (live workout)

> Zrobione 11.11.2026. Ekran `/live` (`src/pages/training/LiveWorkoutPage.tsx`, komponenty `src/components/live/`, logika `src/lib/live/`). Opis działania: [`docs/FEATURES.md`](../FEATURES.md) → „Live workout”.

- [x] Pełny ekran nad aplikacją (portal, własny nagłówek i dolny panel „pod kciuk”), telefon najpierw: przyciski ≥ 48 px, `safe-area-inset-*` (`viewport-fit=cover`), ciemny motyw Chalk & Iron, bez przewijania w poziomie przy 360 px (sprawdzone zrzutem 390 × 844 i 360 × 740), poziomo na telefonie panel przechodzi do bocznej kolumny (`short-landscape`), na komputerze wyśrodkowane `max-w-2xl`.
- [x] Start z dnia planu (`/live?plan=&day=`: ćwiczenia, liczba serii, cele i przerwy z planu) albo „na gorąco” (pusty trening, ćwiczenia dodawane w trakcie przez okno wyboru z wyszukiwarką odporną na literówki). Ekran startu pokazuje dni aktywnego planu i domyślną przerwę (ćwiczenia bez celu z planu, ustawienie tej przeglądarki).
- [x] Zegar całego treningu, pauza / wznowienie (zatrzymuje też przerwę i stoper serii), zakończenie i porzucenie (z potwierdzeniem).
- [x] Ćwiczenie: „Zacznij ćwiczenie”, „Gotowe” / „Następne ćwiczenie”, „Pomiń”, „Wróć do niego”, „Dodaj serię” ponad plan; wskaźnik „Seria x / y” z kropkami, cel z planu, przerwa tego ćwiczenia (−15 / +15 s).
- [x] Przerwa startuje sama po zapisaniu serii (z planu albo domyślna; 0 = bez przerwy): duże cyfry, pasek postępu, −15 s / +15 s, pominięcie, po czasie licznik „+0:12”; faktyczny czas przerwy trafia do `restSeconds` serii, po której była.
- [x] Stoper serii dla utrzymań (odliczanie do celu z planu, potem dalej w górę) i serii na czas; „Stop” wpisuje czas do serii, „Zapisz serię” zatrzymuje działający stoper.
- [x] Szybkie wpisywanie serii: duże −/+ (powtórzenia, utrzymanie, dystans / czas, obciążenie co 2,5 kg, RPE co 0,5, RIR) z możliwością wpisania liczby, podpowiedzi RPE / RIR (`TermTooltip`), notatka do serii, rozgrzewka; wartości wstępnie z celu planu, kolejne serie z poprzedniej.
- [x] Zapisane serie: lista, dotknięcie → edycja (te same kontrolki + przerwa po serii) lub usunięcie.
- [x] Lista ćwiczeń treningu: status, serie x / y, przejście do ćwiczenia, w górę / w dół, pomiń / przywróć, usuń (bez serii), wyłącz z superserii.
- [x] Superserie i kombinacje (istniejąca struktura `group_id` / `sequence`): dodanie ćwiczenia „superseria z bieżącym” (po serii A od razu B bez przerwy, przerwa po rundzie) i „do bieżącej kombinacji” (A → B jako jedna seria, liczby należą do ostatniego ćwiczenia).
- [x] Zawsze widoczne: czas treningu i „ćwiczenie · seria x / y” w nagłówku, cel i nazwa (karta ćwiczenia `ExerciseRefChip`) na górze, przerwa i „Dalej: …” z celem w dolnym panelu.
- [x] Stan odporny na przeładowanie / HMR / uśpiony telefon: wszystkie stopery jako znaczniki czasu (bez liczenia w `setInterval`), sesja w localStorage przy każdej zmianie + w tabeli `drafts` (kind `workout`, klucz `live-session`, bez migracji), nowsza kopia wygrywa, inne karty widzą zmiany (`storage`).
- [x] „Zakończ trening”: podsumowanie, tytuł, RPE treningu, notatki → zwykły trening (`POST …/workouts`: czas trwania, serie z przerwami, notatki, dzień planu; w kalendarzu jak każdy trening), potem podgląd `/workouts/:id`. Ćwiczenia bez serii są pomijane. Sprawdzone na tymczasowej bazie (serwer na innym porcie): zapis, dane serii, link do dnia planu, podgląd.
- [x] Sygnał końca przerwy / celu stopera: krótki dźwięk (Web Audio, odblokowany pierwszym dotknięciem) i wibracja (jeśli telefon ma), do wyłączenia w menu; blokada wygaszania ekranu (Wake Lock) tylko w bezpiecznym kontekście (HTTPS / localhost) — przez http w sieci domowej podpowiedź, bez błędu. Bez service workera.
- [x] EN + PL, nazwy ćwiczeń kanoniczne (angielskie).
