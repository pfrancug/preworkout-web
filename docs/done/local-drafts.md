# Drafty tylko w localStorage

Szkice i stan w trakcie wpisywania zostają na urządzeniu. Sieć jest używana dopiero przy jawnym zapisie (lub zakończeniu treningu na żywo). Joby AI nadal żyją na serwerze (`ai_jobs`).

## Co się zmieniło

- **Trening na żywo:** każda zmiana (serie, czasy startu) idzie do `localStorage`. Zamknięcie karty na tym samym urządzeniu przywraca sesję. Brak `putDraft` / flush `keepalive`. Po zakończeniu lub porzuceniu treningu lokalny szkic (i ewentualny stary szkic serwerowy) jest kasowany. Jeśli na serwerze został stary draft, a lokalnie go nie ma, jednorazowy `GET` kopiuje go do `localStorage`.
- **Edytor planu / treningu i quick log:** `useEditorDraft` zapisuje tylko `localStorage`. Po udanym „Zapisz” szkic jest usuwany (w tym ewentualny stary wiersz w tabeli `drafts`).
- **Dziennik (w tym makra na „Dziś”):** zmiany zostają lokalnie; przycisk „Zapisz” wysyła `PUT /diary` i czyści szkic.
- **Notatka dnia na „Dziś”:** stan lokalny + `localStorage`, zapis na serwer dopiero po „Zapisz”. Notatki w modalu kalendarza już miały przycisk zapisu — handler woła API od razu (bez debounce 500 ms na każdą literę).
- **Szukanie ćwiczeń:** ranking z już załadowanej biblioteki (~1100 pozycji), bez `GET /exercises/search` przy każdym znaku.

## Klawisze localStorage

`preworkout:draft:<personId>:<kind>:<key>` — `plan` / `workout` (edytory), `workout` + `live-session`, `diary` + `full`, `calendar-note` + data.
