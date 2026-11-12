# Szybszy lokalny frontend (sync + polling)

Przyczyna lagów po przejściu `dev:all` na Turso: **każde żądanie HTTP robiło pełny `sync()` repliki z primary** (RTT z Polski zwykle 150–300 ms). Serwer API jest jednowątkowy, więc seria ~13 odczytów przy pierwszym otwarciu strony trwała ~3 s, a polling jobów AI co 2,5 s (także gdy żaden job nie był aktywny — Chat jest zamontowany w `RightPanel` na każdej stronie) blokował kolejne kliknięcia.

Odczyty i tak idą z lokalnej embedded repliki (źródłem prawdy pozostaje Turso). Migracje uruchamiają się tylko przy starcie serwera, nie przy żądaniu.

## Co się zmieniło

- `sync()` przed żądaniem jest throttlowany (domyślnie 2 s, `DATABASE_SYNC_MIN_MS`; `0` = jak dawniej, sync przy każdym requeście). Po lokalnym zapisie kolejny odczyt w tym samym requeście nadal wymusza sync (read-your-writes).
- `/api/health` i `/api/auth/*` nie czekają na sync.
- `useAiJobs` odpytuje API cyklicznie **tylko gdy jest aktywny job** (`pending` / `running`). Przy wejściu na kartę i po powrocie do taba jest jeden odczyt.

Logowanie serii na żywo już było optymistyczne (stan w pamięci + `localStorage` od razu, zapis draftu na serwer z debounce 800 ms) — tu nic nie zmieniano.

Biblioteka ćwiczeń (`GET /exercises`) ma nadal duży payload (~1,5 MB) — to koszt pierwszego otwarcia strony treningowej, nie opóźnienie każdego kliknięcia.

## Pomiar (przed, `127.0.0.1:3001`)

- `/health` (prawie puste body, ale wtedy jeszcze z sync): średnio ~220 ms (min 131, max 277).
- Typowe GET-y (diary, plans, workouts, jobs): ~200–260 ms, praktycznie równe kosztowi sync.
- Burst 13 endpointów jak przy pierwszym otwarciu: ~2,9 s sekwencyjnie, ~3,6 s „równolegle” (i tak serializowane na jednym wątku).

## Pomiar (po zmianie, ten sam `dev:all` po reloadzie `tsx watch`)

- `/health` (bez sync): średnio ~5 ms.
- Typowe GET-y: 2–25 ms (biblioteka ćwiczeń ~64 ms przez payload 1,5 MB).
- Burst 13 endpointów: **121 ms** sekwencyjnie, **77 ms** równolegle (wcześniej 2,9 s / 3,6 s).
- Pierwszy GET po 2 s przerwy nadal płaci raz za sync (~200–300 ms); kolejne w tym oknie są lokalne.
