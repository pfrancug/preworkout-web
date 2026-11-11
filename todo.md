# TODO

Otwarte zadania. Wszystko, co zrobione (przepisanie na local-first SQLite i lokalny model AI), jest w [`docs/done/`](docs/done/README.md), a opis działania aplikacji w [`docs/FEATURES.md`](docs/FEATURES.md).

Zasady pracy: lokalna gałąź `feat/single-user-sqlite`, bez PR-ów, bez push i bez cloud agentów; testów nie piszemy (zasada właściciela); przed każdą migracją kopia bazy pod nową nazwą.

## Do sprawdzenia ręcznie w przeglądarce

Zrobione i sprawdzone na API / tymczasowej kopii bazy, ale nie przeklikane w UI:

- [ ] Wersje robocze planu i treningu: „Przywrócono wersję roboczą · zapisano HH:MM”, „Wyczyść wersję roboczą”, okno „Zostań / Wyjdź” przy wyjściu z niezapisanymi zmianami (router danych).
- [ ] Nazwy ćwiczeń jako chipy z podpowiedzią w raportach i w czacie (także aliasy w podpowiedzi).
- [ ] Czy czat faktycznie woła `search_exercises` przed zaproponowaniem ćwiczeń.
- [ ] Edycja aliasów na stronie ćwiczeń (dodaj / usuń, komunikaty kolizji EN + PL).
- [ ] Notatki do serii na liście treningów / w dniu kalendarza i w podsumowaniach serii (przegląd szybkiego zapisu, tabela „Źródło”).
- [ ] „Przetwórz ponownie” (`/workouts/:id/reprocess`): przycisk tylko przy treningu z notatki, przegląd, okno potwierdzenia z ostrzeżeniem o ręcznych zmianach, nadpisanie (kalendarz / lista odświeżone), EN + PL.
- [ ] Karta ćwiczenia (najechanie / fokus / dotknięcie): podgląd i edytor treningu (także kroki kombinacji), lista treningów, dzień w kalendarzu, plan (podgląd i edytor), przegląd szybkiego zapisu, raporty / czat, biblioteka; Escape, dotknięcie poza kartą, klawiatura (Enter → linki), telefon, karta w oknie wyboru ćwiczenia; link „Szukaj przykładów” gdy brak linków; EN + PL.
- [ ] Treningi jako wydarzenia w kalendarzu (miesiąc i tydzień): akcent Ember, ikona, czas trwania, klik → podgląd; odświeżenie po zapisie / usunięciu; trening połączony z aktywnością kalendarza jako jedno wydarzenie.
- [ ] Podgląd zapisanego treningu (`/workouts/:id`) i planu (`/plans/:id`) tylko do odczytu: chipy serii, superserie, sesje na czas, sekcja „Źródło”, baner wersji roboczej, przycisk „Edytuj” → `/edit`, po zapisie powrót do podglądu; telefon, EN + PL.
- [ ] Sekcja „Źródło / Source” w edytorze treningu: oryginalny tekst, tabela dopasowań i wyróżnienia zmian (przed i po zapisie).
- [ ] Szybki zapis (`/workouts/quick`): przegląd, wybór ćwiczenia, „Pomiń”, „Dodaj jako alias”, przejście do edytora z wersją roboczą i zapis; superseria / kombinacja w edytorze.
- [ ] Telefon: przy `npm run dev:all` otworzyć wypisany adres `http://192.168.x.x:5173` w tej samej Wi-Fi — lista, dodanie treningu (nowe id bez `randomUUID`), czat / szybki zapis (strumień przez proxy).
- [ ] Prowadź trening na telefonie (`/live`, http w sieci domowej): start z dnia planu i na gorąco, przerwa (−15 / +15, pomiń, dźwięk / wibracja po odblokowaniu dotknięciem), stoper utrzymania, edycja serii, superseria / kombinacja, przeładowanie strony w trakcie przerwy, pauza, zakończenie → podgląd i kalendarz, porzucenie; poziomo; baner „Trening w toku” i karta na pulpicie; EN + PL.

## Mapa mięśni / model 3D

Specyfikacja i licencje: [`docs/research/3d-anatomy.md`](docs/research/3d-anatomy.md).

- [ ] Dane: migracja `exercises.muscles_primary` (główne vs pomocnicze, ze źródeł seedów; kopia bazy przed migracją).
- [ ] `shared/muscleGroups.ts`: taksonomia ~21 grup + mapowanie 74 wartości `muscles` (wagi przy rozbiciu, „inne”).
- [ ] API `GET …/analytics/muscles?from&to&metric`: serie robocze ważone (główne 1,0 / pomocnicze 0,5), kombinacje = seria dla każdego ćwiczenia, serie na czas jako ekwiwalent, bez rozgrzewki.
- [ ] Faza 1 (2D): mapa SVG przód / tył (MIT, np. `react-muscle-highlighter`), heatmapa Ember, legenda z liczbami, lista grup („najmniej trenowane”), klik → ćwiczenia z biblioteki, zakres dat, EN + PL, telefon.
- [ ] Linki do physio-pedia.com wpisane ręcznie (tylko linki, bez treści i bez automatu — ToS).
- [ ] Ekran „Źródła i licencje” (atrybucje modeli / SVG) przed udostępnieniem.
- [ ] Faza 2 (3D): R3F + drei leniwie; model z BodyParts3D 4.0 (CC BY 4.0) uproszczony do ≤ 3–5 MB (prototyp: Écorché GLB, CC BY-SA 4.0); fallback do 2D.

## Pomysły

- [ ] Korekta planu: dopracować prompt — w ostatnim teście `qwen3.5:9b` zmniejszył zakres Dip przy RPE 8 na górze zakresu (powinna być progresja).
