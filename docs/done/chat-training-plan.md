# Plan treningowy z czatu

> Zrobione 11.11.2026. Czat (`src/components/Chat.tsx`): narzędzie `propose_training_plan`, karta `src/components/chat/ProposedPlanCard.tsx`, logika `server/ai/proposePlan.ts`. Opis działania: czat w aplikacji.

- [x] W istniejącym czacie na stronie można poprosić o ułożenie planu na podstawie ostatnich treningów (i profilu). Model nie dopytuje — dni w tygodniu, długość cyklu i cele wnioskuje z historii, chyba że użytkownik poda je w wiadomości.
- [x] Przepływ: model czyta log treningów (sesje, ćwiczenia, serie, RPE, notatki), profil i notatki trenera (`get_coach_notes`: periodization, progressions; te same `docs/coach/*` co przy korekcie planu), wyszukuje ćwiczenia w bibliotece (`search_exercises` / FTS) i wywołuje narzędzie `propose_training_plan`.
- [x] Narzędzie tylko proponuje: serwer rozwiązuje nazwy ćwiczeń do kanonicznych id z biblioteki (jak przy propozycjach korekty planu), nadaje id dni i pozycji, składa obiekt zgodny z modelem planu (`server/training/plans.ts`). Model nie ma narzędzia zapisu i nic nie zapisuje w bazie.
- [x] Czat pokazuje kartę propozycji (dni, ćwiczenia, serie / powtórzenia albo utrzymania, RPE, przerwy): własny, zwarty wygląd pod telefon, spójny z aplikacją, nie formularz shadcn. Jedna główna akcja: „Zapisz jako nowy plan” / “Save as new plan”. Po zapisie (`POST /api/people/:id/plans`, `isActive: false`) karta zamienia się w link do `/plans/:id`.
- [x] Propozycja jest trzymana w historii czatu (w JSON `parts`, bez nowej migracji), więc przeładowanie strony nie gubi karty ani linku po zapisie.
- [x] EN + PL. Bez testów. Lokalna baza `data/preworkout.sqlite` nietknięta; migracja nie była potrzebna.
