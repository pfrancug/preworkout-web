# Zadania AI i sesja treningu w tle (przetrwanie zamknięcia karty)

**Cel:** zamknięcie lub zminimalizowanie karty (zwłaszcza iOS Safari) nie przerywa generowania planu / odpowiedzi czatu i nie gubi aktywnego treningu.

## Generowanie AI (czat, utworzenie planu, korekta)

- Serwer nie przerywa pracy, gdy klient się rozłączy. Generowanie jest oderwane od strumienia HTTP; na Vercel funkcję utrzymuje `waitUntil` z `@vercel/functions` (w granicach `maxDuration` 300).
- Wynik trafia do bazy: rekord `ai_jobs` (`db/migrations/015_ai_jobs.sql`, status `pending` / `running` / `done` / `error`, odwołanie do planu, propozycji albo wiadomości) oraz — dla czatu — dopisanie wiadomości po stronie serwera (`appendChatMessage` / `updateChatMessage`), bez nadpisywania całej historii przez klienta w trakcie strumienia.
- Klient po powrocie na kartę albo po reloadzie odpytuje `GET /api/people/:id/ai/jobs` (polling gdy karta jest widoczna) i odświeża listę planów / konwersację. UI: „Generuje się w tle…” / „Pisze…”.
- Drugie równoległe tworzenie lub korekta tego samego planu wraca `409`; klient może podjąć istniejące zadanie.

## Aktywny trening

- Stoper i przerwy są liczone od zapisanych znaczników czasu (elapsed liczone przy wznowieniu, nie tylko w pamięci JS).
- Stan sesji jest zapisywany przy każdej zmianie (localStorage) i jako draft serwerowy (`kind=workout`, klucz `live-session`); flush przy `pagehide` / `visibilitychange` używa `fetch(..., { keepalive: true })`, żeby iOS nie anulował zapisu przy zamykaniu karty.
