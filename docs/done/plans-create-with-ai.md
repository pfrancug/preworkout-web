# Plan treningowy z przycisku „Utwórz z AI”

> Zrobione 11.11.2026. Strona planów (`PlansPage`, `/plans`): przycisk „Utwórz z AI” / “Create with AI”. Logika: `server/ai/generatePlan.ts` (ten sam flow co `propose_training_plan` w czacie).

- [x] Jedno kliknięcie: model układa plan na podstawie ostatnich treningów i profilu, bez dodatkowych pytań i kroków. Plan jest zapisywany od razu (`POST` przez serwer, `isActive: false`) i użytkownik ląduje na `/plans/:id` (widok, później można edytować).
- [x] Ekran ładowania (własny overlay, nie formularz shadcn) i błąd z ponowieniem próby. EN + PL.
- [x] Endpoint `POST /api/people/:id/ai/create-plan` (SSE: `meta` → `{ plan }` → `[DONE]`). Bez testów. Lokalna baza `data/preworkout.sqlite` nietknięta; migracja nie była potrzebna.
