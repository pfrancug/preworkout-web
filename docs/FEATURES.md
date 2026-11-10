# PreWorkout — Feature Map

Code-oriented overview of the app. Setup/run instructions: [setup.md](./setup.md). Summary: [readme.md](../readme.md). Rewrite checklist: [`todo.md`](../todo.md).

**Shape:** local-only, single-user tool — Vite SPA + local Node API (`server/`, Hono) + SQLite file on disk. No login, no Firebase, no Vercel, no mobile/PWA packaging. The owner can manage additional **people** (e.g. clients) and switch the whole app to any of them.

---

## Pages / screens

Routing: `src/AppRoutes.tsx`. Nav: `src/components/AppSidebar.tsx`. Page titles: `PAGE_TITLE_KEYS` in `src/components/AppLayout.tsx`.

| Route                   | Page                      | Purpose                                                                      |
| ----------------------- | ------------------------- | ---------------------------------------------------------------------------- |
| `/`, `/dashboard`       | `MainPage`                | Charts / today overview (`TodayPanel`, spark charts)                         |
| `/diary`                | `DiaryPage`               | Daily weight + macros table                                                  |
| `/calendar`             | `CalendarPage`            | FullCalendar: activities and notes                                           |
| `/calculator`           | `CalculatorPage`          | TDEE / calorie targets from the profile                                      |
| `/chat`                 | `ChatPage`                | AI assistant (also available as the right-hand panel)                        |
| `/settings`             | redirect                  | → `/settings/profile`                                                        |
| `/settings/profile`     | `ProfileSettingsPage`     | Profile of the **active person**: name, age, height, sex, avatar             |
| `/settings/categories`  | `CategoriesSettingsPage`  | Custom activity categories of the active person                              |
| `/settings/preferences` | `PreferencesSettingsPage` | UI preferences, language, default calendar view (global)                     |
| `/admin`                | `AdminPage`               | People management: list, create, edit, delete (with confirmation), switch to |

Unknown paths redirect to `/`.

---

## People & the active person

- Table `people`; the owner is the fixed row `id = 'owner'` (`OWNER_ID` in `src/constants/owner.ts`), cannot be deleted.
- `PersonSwitcher` in the sidebar header lists the owner + all people. The choice is stored in `localStorage` (`preworkout.activePersonId`) and falls back to the owner if the person no longer exists.
- `ActivePersonProvider` (`useActivePerson()`) holds the people list and active id. `PersonScope` remounts `SettingsProvider` + `DataProvider` when the active person changes, so every page (dashboard, diary, calendar, categories, calculator, profile, AI chat history and the dataset sent to Grok) works on that person's data.
- App preferences (language, sidebar/chat panel state, calendar view) are global, not per person.
- Deleting a person cascades to all of their data (`ON DELETE CASCADE`).

---

## Data model (SQLite)

Schema: `db/migrations/001_init.sql` (applied on server start, tracked in `schema_migrations`). SQL lives in `server/repository.ts`; shared types in `shared/types.ts`.

| Table                 | Contents                                                                                       |
| --------------------- | ---------------------------------------------------------------------------------------------- |
| `people`              | id, is_owner, profile (name, age, height, sex, avatar_url), categories_initialized, timestamps |
| `app_preferences`     | Global UI preferences: key → JSON value                                                        |
| `diary_entries`       | Per person: date, weight, macros, completed                                                    |
| `activity_categories` | Per person: custom categories (name, icon, color, archived, order)                             |
| `calendar_entries`    | Per person: date, activity/custom entry, time range, note                                      |
| `calendar_notes`      | Per person: date → note                                                                        |
| `chat_messages`       | Per person: AI chat history (`role`, `parts` JSON, optional attached dataset)                  |

---

## Local API (`server/`)

Hono on `@hono/node-server`, run with `tsx`; binds to `127.0.0.1:${API_PORT:-3001}`. Vite (dev and preview) proxies `/api`. No auth, no rate limits.

| Endpoint                                                                       | Purpose                                                                                                       |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| `GET /api/health`                                                              | Liveness                                                                                                      |
| `GET/PUT /api/preferences`                                                     | Global UI preferences                                                                                         |
| `GET/POST /api/people`                                                         | List / create people                                                                                          |
| `GET/PATCH/DELETE /api/people/:id`                                             | Read / update / delete a person (deleting `owner` → 403)                                                      |
| `GET/PUT /api/people/:id/settings`                                             | Profile                                                                                                       |
| `GET/PUT /api/people/:id/diary`                                                | Diary rows                                                                                                    |
| `GET/PUT /api/people/:id/categories`                                           | Activity categories                                                                                           |
| `GET/POST /api/people/:id/calendar/entries`, `PATCH/DELETE …/entries/:entryId` | Calendar entries                                                                                              |
| `GET /api/people/:id/calendar/notes`, `PUT …/notes/:date`                      | Calendar notes                                                                                                |
| `GET/PUT/DELETE /api/people/:id/messages`                                      | AI chat history                                                                                               |
| `POST /api/ai/grok`                                                            | Streams Grok (`grok-4-1-fast-reasoning`) as SSE, with the `calculate_daily_calories` tool (`server/tools.ts`) |

Client: `src/lib/api/*` (fetch + a small subscribe/invalidate store; mutations refetch). Env: `XAI_API_KEY` (AI only), optional `SQLITE_PATH`, `API_PORT`.

---

## AI chat

- UI: `ChatPage`, `Chat` component; the diary can be attached as context.
- History persisted per person in `chat_messages`; no quotas or usage tracking.
- Only Grok (xAI) is wired; there is no Gemini provider.
- Planned: a local model via Ollama with an xAI ⇄ local switch — see [LOCAL-AI.md](./LOCAL-AI.md) and `todo.md` section 13.

---

## Import of the old Firebase export

`scripts/import-owner-export.ts` (`npm run import:owner -- …`) reads `private-export/<folder>/owner/users.json` and replaces the chosen parts (`--profile`, `--diary`, `--calendar`, `--notes`, `--all`) of one person (`--person`, default `owner`). Dry run unless `--confirm`. Never imports messages, preferences, limits, sharing or trainer data.

---

## i18n

`i18next` — `src/i18n/locales/{en,pl}/`: `admin`, `calculator`, `calendar`, `chat`, `common`, `dashboard`, `diary`, `settings`.

---

## Quality

- No automated tests (owner decision) — no Vitest/Playwright in the repo.
- Husky `pre-commit` → lint-staged (ESLint + Prettier) + `npm run typecheck` (app, node and server configs).
- `npm run validate` = typecheck + lint. No GitHub Actions workflows.

---

## Key source map

```
src/pages/           UI screens (admin/ = people dialogs, settings/, Calculator/)
src/components/      Layout, sidebar + PersonSwitcher, calendar, chat, charts, ui/
src/contexts/        ActivePerson, Settings, Data providers + hooks
src/lib/api/         Fetch client for the local API
server/              Hono API, SQLite access, Grok route
shared/              Types shared by src/ and server/
db/migrations/       SQL schema migrations
scripts/             import-owner-export.ts
```
