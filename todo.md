# TODO

Otwarte zadania. Wszystko, co zrobione (przepisanie na local-first SQLite i lokalny model AI), jest w [`docs/done/`](docs/done/README.md), a opis działania aplikacji w [`docs/FEATURES.md`](docs/FEATURES.md).

Zasady pracy: lokalna gałąź `feat/single-user-sqlite`, bez PR-ów, bez push i bez cloud agentów; testów nie piszemy (zasada właściciela); przed każdą migracją kopia bazy pod nową nazwą.

## Decyzje właściciela (czekają)

- [ ] Scalenie `feat/single-user-sqlite` do `main`.
- [ ] Ewentualna zmiana nazwy folderu projektu / repozytorium.
- [ ] Vercel — wszystko, co dotyczy Vercel, tylko po decyzji właściciela (aplikacja działa wyłącznie lokalnie).

## Do sprawdzenia ręcznie w przeglądarce

Zrobione i sprawdzone na API / tymczasowej kopii bazy, ale nie przeklikane w UI:

- [ ] Wersje robocze planu i treningu: „Przywrócono wersję roboczą · zapisano HH:MM”, „Wyczyść wersję roboczą”, okno „Zostań / Wyjdź” przy wyjściu z niezapisanymi zmianami (router danych).
- [ ] Nazwy ćwiczeń jako chipy z podpowiedzią w raportach i w czacie (także aliasy w podpowiedzi).
- [ ] Czy czat faktycznie woła `search_exercises` przed zaproponowaniem ćwiczeń.
- [ ] Edycja aliasów na stronie ćwiczeń (dodaj / usuń, komunikaty kolizji EN + PL).
- [ ] Szybki zapis (`/workouts/quick`): przegląd, wybór ćwiczenia, „Pomiń”, „Dodaj jako alias”, przejście do edytora z wersją roboczą i zapis; superseria / kombinacja w edytorze.

## Pomysły

- [ ] Korekta planu: dopracować prompt — w ostatnim teście `qwen3.5:9b` zmniejszył zakres Dip przy RPE 8 na górze zakresu (powinna być progresja).
- [ ] Szybki zapis: tytuł treningu bywa po angielsku przy języku PL.
