# Osoby (people) i profil właściciela

> Zrobione — punkty przeniesione z [`todo.md`](../../todo.md) 11.11.2026 bez zmian treści (numeracja sekcji jak w dawnym `todo.md`). Aktualny opis działania: [`docs/FEATURES.md`](../FEATURES.md).

## 7. Profil właściciela + admin = zarządzanie osobami

| Było                                        | Ma być                                      |
| ------------------------------------------- | ------------------------------------------- |
| Profil = konto Google                       | Profil = właściciel (dane z dumpa / ręczne) |
| `/admin` = konta Auth + limity AI + trainer | `/admin` = CRUD osób w SQLite               |
| Self-signup użytkowników                    | Tylko właściciel tworzy people i ich dane   |

- [x] Przepisanie `AdminPage` / `AdminUserRow` / `AdminAnalyticsCard` — bez directory, limit modes, usage stats, set-trainer. _(`/admin` = lista osób: dodaj / edytuj / usuń z potwierdzeniem / przełącz; `AdminUserRow` i `AdminAnalyticsCard` usunięte.)_
- [x] Usunąć `src/firebase/admin.ts`, `message-limits.ts`. _(src/firebase/ usuniete w sekcji 4)_
- [x] UI CRUD osoby + edycja jej diary/calendar (UX do doprecyzowania w „Do rozważenia”). _(Globalny przełącznik aktywnej osoby w nagłówku sidebara; cała aplikacja działa na `/api/people/:personId/...`, wybór w localStorage, fallback do właściciela.)_
- [x] `ProfileSettingsPage` zostaje dla właściciela. _(Edytuje profil aktywnej osoby — dla właściciela to profil właściciela.)_
