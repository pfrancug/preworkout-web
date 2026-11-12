# Cache biblioteki ćwiczeń i kolejka zapisów (outbox)

Biblioteka ćwiczeń (~1113 pozycji) jest trzymana w IndexedDB (`preworkout`, store `exercises` + `meta`). Media zostają jako URL-e (`links`, `sourceUrl`) — w payloadzie nie ma binariów.

## Wersjonowanie (automatyczne)

- Kolumna `updated_at` jest na `exercises` od `002_training`; migracja `016_exercise_soft_delete` dopisuje `deleted_at`, uzupełnia puste `updated_at` i przebudowuje trigger FTS, żeby miękko usunięty wiersz wypadł z indeksu.
- Usunięcie ćwiczenia to `UPDATE deleted_at` (tylko nieużywane custom, jak wcześniej). Wiersze w Turso nie są twarde usuwane.
- Wersja biblioteki = `max(updated_at)` + liczba wszystkich wierszy (także usuniętych), ETag `"updatedAt:count"`.
- `GET /api/exercises` zwraca aktywną listę, ustawia ETag i `Cache-Control: private, must-revalidate`, na `If-None-Match` odpowiada `304`.
- `GET /api/exercises/sync?since=` (albo `If-None-Match`) zwraca `304` albo `{ etag, updatedAt, count, changed, deleted }`. `since` jest włącznie (`updated_at >= since`).
- Klient pokazuje najpierw kopię z IndexedDB, potem dociąga delty i je dokłada. Ćwiczenie dodane przez użytkownika jest od razu wpisywane do pamięci i do IndexedDB.

## Outbox

Jawny zapis dziennika, notatki kalendarza / wpisu, planu albo treningu (w tym zakończenie live), który padnie przez brak sieci (`TypeError` / Failed to fetch / `navigator.onLine === false`), trafia do store `outbox` (to samo IndexedDB). Ta sama para kind+klucz jest nadpisywana. Ponowienie idzie przy evencie `online`, powrocie karty na pierwszy plan i przy starcie aplikacji. Tworzenie planu i treningu wysyła `id` z klienta, więc ponowiony POST nie dokłada drugiego wiersza. Błędy walidacji 4xx nie są kolekowane. W UI widać pasek “Czeka na sieć” / “Waiting for network”.

## Rozmiar payloadu (zmierzone 12.11.2026, lokalne `GET /api/exercises`)

- 1113 ćwiczeń (aktywnych)
- surowy JSON: 1598,5 KB (1 636 864 bajtów)
- gzip (poziom 6, typowy): 214,9 KB (220 058 bajtów)

Lokalny serwer deweloperski nie kompresuje odpowiedzi; produkcja (Vercel) kompresuje typowo gzip/brotli. W JSON są tylko URL-e mediów (`links`, `sourceUrl`), bez binariów.
