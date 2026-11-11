# Dostęp z telefonu w domowej sieci (LAN)

> Zrobione 11.11.2026. Opis: [`docs/setup.md`](../setup.md) → „Phone on the local network”.

- [x] Jak w SwipeStats: `npm run dev` / `dev:all` — Vite domyślnie na wszystkich interfejsach (`server.host: true`, port `5173`), API dalej na `127.0.0.1` za proxy `/api` (frontend używa tylko względnych `/api`). Osobny skrypt `dev:lan` (pierwsza wersja) usunięty.
- [x] Przy starcie wypisuje adres dla telefonu (`http://<IPv4 Wi-Fi / Ethernet>:5173`), bez wirtualnych kart (Hyper-V, WSL, Docker).
- [x] Proxy `/api` na `127.0.0.1` zamiast `localhost` (API słucha tylko na IPv4).
- [x] `crypto.randomUUID` działa tylko w bezpiecznym kontekście (HTTPS / localhost) — `src/lib/id.ts` z fallbackiem na `crypto.getRandomValues` (nowe ćwiczenia / serie, kategorie, kategorie w kalendarzu na telefonie).
- [x] Sprawdzone: brak service workera / PWA / schowka, Ollama i xAI tylko po stronie serwera, Vite przepuszcza hosty będące adresem IP. Dokumentacja: zapora Windows (sieć prywatna), brak logowania.
