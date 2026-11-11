# PreWorkout — Feature Map

Code-oriented overview of the app. Setup/run instructions: [setup.md](./setup.md). Summary: [readme.md](../readme.md). Rewrite checklist: [`todo.md`](../todo.md).

**Shape:** local-only, single-user tool — Vite SPA + local Node API (`server/`, Hono) + SQLite file on disk. No login, no Firebase, no Vercel, no mobile/PWA packaging. The owner can manage additional **people** (e.g. clients) and switch the whole app to any of them.

---

## Pages / screens

Routing: `src/AppRoutes.tsx`. Nav: `src/components/AppSidebar.tsx`. Page titles: `PAGE_TITLE_KEYS` in `src/components/AppLayout.tsx`.

| Route                            | Page                      | Purpose                                                                                                                                                                                                                                 |
| -------------------------------- | ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/`, `/dashboard`                | `MainPage`                | Charts / today overview (`TodayPanel`, spark charts)                                                                                                                                                                                    |
| `/diary`                         | `DiaryPage`               | Daily weight + macros table                                                                                                                                                                                                             |
| `/calendar`                      | `CalendarPage`            | FullCalendar: activities and notes                                                                                                                                                                                                      |
| `/calculator`                    | `CalculatorPage`          | TDEE / calorie targets from the profile; save the daily kcal/macro goal                                                                                                                                                                 |
| `/chat`                          | `ChatPage`                | AI assistant (also available as the right-hand panel)                                                                                                                                                                                   |
| `/reports`                       | `ReportsPage`             | AI reports per person: results evaluation, training cycle summary, weight / kcal / macro summary (generate, read, delete)                                                                                                               |
| `/system`                        | `SystemPage`              | AI system status (refresh every 5 s): pipeline steps from data to owner approval, configured / active / other installed models with state, models in memory (VRAM, GPU %, context), task → model table, usage history, "Load model now" |
| `/settings`                      | redirect                  | → `/settings/profile`                                                                                                                                                                                                                   |
| `/settings/profile`              | `ProfileSettingsPage`     | Profile of the **active person**: name, age, height, sex, avatar                                                                                                                                                                        |
| `/settings/categories`           | `CategoriesSettingsPage`  | Custom activity categories of the active person                                                                                                                                                                                         |
| `/settings/preferences`          | `PreferencesSettingsPage` | UI preferences, language, default calendar view (global)                                                                                                                                                                                |
| `/admin`                         | `AdminPage`               | People management: list, create, edit, delete (with confirmation), switch to                                                                                                                                                            |
| `/workouts`                      | `WorkoutsPage`            | Workout log of the active person; start a session from a day of the active plan                                                                                                                                                         |
| `/workouts/new`, `/workouts/:id` | `WorkoutEditorPage`       | Log / edit a session: exercises, sets (reps / hold / +kg / assistance / RPE / RIR / rest), plan targets. Query: `?date=`, `?plan=&day=`                                                                                                 |
| `/plans`                         | `PlansPage`               | Training plans; activate / deactivate (one active per person), delete                                                                                                                                                                   |
| `/plans/:planId/adjust`          | `PlanAdjustPage`          | AI plan adjustment: generate a proposal, review the diff (before → after, reason), accept selected changes / reject                                                                                                                     |
| `/plans/new`, `/plans/:id`       | `PlanEditorPage`          | Plan (goal, dates, weeks), days, exercises with targets; "Log this day"                                                                                                                                                                 |
| `/exercises`                     | `ExercisesPage`           | Exercise library: server-ranked FTS5 search, filters (type, category, level), progression chain, custom exercises                                                                                                                       |

Unknown paths redirect to `/`.

---

## People & the active person

- Table `people`; the owner is the fixed row `id = 'owner'` (`OWNER_ID` in `src/constants/owner.ts`), cannot be deleted.
- `PersonSwitcher` in the sidebar header lists the owner + all people. The choice is stored in `localStorage` (`preworkout.activePersonId`) and falls back to the owner if the person no longer exists.
- `ActivePersonProvider` (`useActivePerson()`) holds the people list and active id. `PersonScope` remounts `SettingsProvider` + `DataProvider` when the active person changes, so every page (dashboard, diary, calendar, categories, calculator, profile, AI chat history and the AI facts/tools) works on that person's data.
- App preferences (language, sidebar/chat panel state, calendar view) are global, not per person.
- Deleting a person cascades to all of their data (`ON DELETE CASCADE`).

---

## Data model (SQLite)

Schema: `db/migrations/*.sql` (applied on server start, tracked in `schema_migrations`): `001_init` core, `002_training` training tables, `003_seed_exercises` exercise library seed, `004_chat_provider` provider/model per chat message, `005_nutrition_goals` daily kcal/macro goal, `006_exercises_fts` FTS5 index of the exercise library, `007_ai_reports` saved AI reports, `008_plan_proposals` AI plan change proposals, `009_seed_gym_exercises` gym / mobility / cardio exercises from free-exercise-db, `010_nutrition_goal_history` goal versions, `011_drafts` unsaved editor drafts, `012_exercise_aliases` common alternative names (synonyms) for library exercises. SQL lives in `server/repository.ts` and `server/training/*.ts`; shared types in `shared/types.ts` and `shared/training.ts` (zod).

| Table                               | Contents                                                                                                                                                                                                                                                            |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `people`                            | id, is_owner, profile (name, age, height, sex, avatar_url), categories_initialized, timestamps                                                                                                                                                                      |
| `app_preferences`                   | Global UI preferences: key → JSON value                                                                                                                                                                                                                             |
| `diary_entries`                     | Per person: date, weight, macros, completed                                                                                                                                                                                                                         |
| `activity_categories`               | Per person: custom categories (name, icon, color, archived, order)                                                                                                                                                                                                  |
| `calendar_entries`                  | Per person: date, activity/custom entry, time range, note                                                                                                                                                                                                           |
| `calendar_notes`                    | Per person: date → note                                                                                                                                                                                                                                             |
| `chat_messages`                     | Per person: AI chat history (`role`, `parts` JSON, optional attached dataset, `provider` + `model` of answers)                                                                                                                                                      |
| `nutrition_goals`                   | Per person: daily goal — `kcal`, optional `protein` / `fat` / `carbs` (g)                                                                                                                                                                                           |
| `nutrition_goal_history`            | Per person and start date (`valid_from`): goal version; all values `NULL` = goal removed from that date                                                                                                                                                             |
| `ai_reports`                        | Per person: saved AI report — `type`, date range, `provider` + `model`, `lang`, `focus`, markdown `content`, `facts` JSON the model got                                                                                                                             |
| `plan_proposals`                    | AI plan change proposals: plan + its `updated_at` (stale check), provider/model, instructions, summary, resolved `changes` and `dropped` JSON, `status` (pending / accepted / rejected), accepted indexes, `plan_before` snapshot                                   |
| `exercises`                         | Shared library: name, `modality` (calisthenics now; gym/cardio/mobility ready), category, muscles, equipment, difficulty, `measurement` (reps / hold / reps_weight / distance_time), variants, prev/next progression links, source + license, `is_custom`, archived |
| `exercises_fts`                     | FTS5 (`unicode61`, diacritics-insensitive) over name, aliases, family, muscles, category, equipment, description; kept in sync by triggers                                                                                                                          |
| `training_plans`                    | Per person: name, goal, notes, start/end, weeks, `is_active` (max one per person)                                                                                                                                                                                   |
| `plan_days`, `plan_exercises`       | Plan days (optional week) and exercises with targets: sets, reps/hold range, +kg, RPE, rest, progression target                                                                                                                                                     |
| `workout_sessions`                  | Per person: date, title, activity category, optional calendar entry / plan day, duration, RPE, notes                                                                                                                                                                |
| `workout_exercises`, `workout_sets` | Exercises of a session (variant, plan exercise link) and sets: reps, hold s, +kg, distance, time, assistance (+note), RPE, RIR, rest, warm-up, notes                                                                                                                |

---

## Local API (`server/`)

Hono on `@hono/node-server`, run with `tsx`; binds to `127.0.0.1:${API_PORT:-3001}`. Vite (dev and preview) proxies `/api`. No auth, no rate limits.

| Endpoint                                                                                                                                           | Purpose                                                                                                                                                                                          |
| -------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /api/health`                                                                                                                                  | Liveness                                                                                                                                                                                         |
| `GET/PUT /api/preferences`                                                                                                                         | Global UI preferences                                                                                                                                                                            |
| `GET/POST /api/people`                                                                                                                             | List / create people                                                                                                                                                                             |
| `GET/PATCH/DELETE /api/people/:id`                                                                                                                 | Read / update / delete a person (deleting `owner` → 403)                                                                                                                                         |
| `GET/PUT /api/people/:id/settings`                                                                                                                 | Profile                                                                                                                                                                                          |
| `GET/PUT /api/people/:id/diary`                                                                                                                    | Diary rows                                                                                                                                                                                       |
| `GET/PUT /api/people/:id/categories`                                                                                                               | Activity categories                                                                                                                                                                              |
| `GET/POST /api/people/:id/calendar/entries`, `PATCH/DELETE …/entries/:entryId`                                                                     | Calendar entries                                                                                                                                                                                 |
| `GET /api/people/:id/calendar/notes`, `PUT …/notes/:date`                                                                                          | Calendar notes                                                                                                                                                                                   |
| `GET/PUT/DELETE /api/people/:id/messages`                                                                                                          | AI chat history                                                                                                                                                                                  |
| `GET/POST /api/exercises`, `GET/PUT/DELETE /api/exercises/:id`                                                                                     | Exercise library (delete only custom, unused exercises → else 409)                                                                                                                               |
| `PUT /api/exercises/:id/aliases` `{ aliases }`                                                                                                     | Replace an exercise's alternative names; 400 duplicate / own name, 409 when another exercise already has that name or alias (matching ignores case, punctuation, spacing, plural)                |
| `GET /api/exercises/search?q=&limit=`                                                                                                              | FTS5 search (bm25, prefix match, exact name first; any-term and LIKE fallbacks) → `{ id, name }[]`                                                                                               |
| `GET/POST /api/people/:id/plans`, `GET/PUT/DELETE …/plans/:planId`, `POST …/plans/:planId/activate`                                                | Training plans with days + exercises (full document PUT; items keep their ids)                                                                                                                   |
| `GET/POST /api/people/:id/workouts[?from&to]`, `GET/PUT/DELETE …/workouts/:workoutId`                                                              | Workout sessions with exercises + sets                                                                                                                                                           |
| `GET /api/people/:id/analytics/summary?days=` (or `from`/`to`), `…/analytics/exercises`, `…/analytics/cycle`                                       | Code-computed stats: weight trend, nutrition, activities/workouts, per-exercise progress; cycle report vs the previous period                                                                    |
| `GET/PUT /api/people/:id/goals`                                                                                                                    | Daily kcal / macro goal (`null` values; all `null` removes it)                                                                                                                                   |
| `GET /api/people/:id/goals/history`                                                                                                                | Goal versions, oldest first                                                                                                                                                                      |
| `GET /api/ai/status`                                                                                                                               | xAI key present? Ollama reachable, which models are pulled, model in use                                                                                                                         |
| `POST /api/ai/warmup`                                                                                                                              | Load the local model into memory now (time-boxed); `503` + `code` on failure                                                                                                                     |
| `GET /api/system`                                                                                                                                  | AI system status: chosen provider + active model, xAI / Ollama status (version, installed, loaded), config, pipeline steps, per-task config, model usage counts. Read-only (never loads a model) |
| `POST /api/people/:id/ai/chat`                                                                                                                     | SSE chat (`meta` → `text` chunks → `[DONE]`, or `error`) with the chosen provider, person-scoped tools and the fact pack; `503` + `code` when the provider is unavailable                        |
| `POST /api/people/:id/ai/reports`, `GET …/ai/reports[/:reportId]`, `DELETE …/ai/reports/:reportId`                                                 | Report generation as SSE (same events as the chat, then `{ report }`), list, read (with facts), delete                                                                                           |
| `POST /api/people/:id/plans/:planId/ai/adjust`, `GET …/plans/:planId/proposals`, `POST …/proposals/:proposalId/accept` (`{ indexes? }`) / `reject` | AI plan adjustment as SSE (ends with `{ proposal }`), list, decide; `409` when already decided or the plan was edited since                                                                      |
| `GET/PUT/DELETE /api/people/:id/drafts/:kind/:key` (`kind` = `plan` / `workout`, `key` = id or `new…`)                                             | Unsaved editor drafts (`{ data, updatedAt }`, newer wins); the editors also keep a copy in localStorage                                                                                          |

Client: `src/lib/api/*` (fetch + a small subscribe/invalidate store; mutations refetch). Env: `XAI_API_KEY` (xAI only), `OLLAMA_BASE_URL` / `OLLAMA_MODEL` (local AI), optional `XAI_MODEL`, `SQLITE_PATH`, `API_PORT`.

---

## Training (calisthenics first)

- Exercise library seeded from [Martjn/calisthenics_exercises](https://huggingface.co/datasets/Martjn/calisthenics_exercises) (Apache-2.0) and [RafaelJaime/calisthenics_exercises](https://huggingface.co/datasets/RafaelJaime/calisthenics_exercises) (CC0): 254 exercises after merging duplicates, with progression chains. Plus 858 gym (`modality` gym), stretching (mobility) and cardio exercises from [free-exercise-db](https://github.com/yuhonas/free-exercise-db) (Unlicense / public domain; 18 duplicates of the calisthenics seed skipped; rows are skipped when the id or name already exists). The library page ranks results with `GET /api/exercises/search` (debounced, client filter as fallback). Generator + attribution: `db/seeds/` (`build_exercises.py`, `build_gym_exercises.py`, `README.md`). Exercise data stays in English; the UI is translated. Aliases (`exercises.aliases`, seeded in `012_exercise_aliases` and editable on the exercise page) are searched by FTS5 and resolved to the canonical library name everywhere: search, `[[Name]]` chips in reports / chat (tooltip lists them), AI tools and plan-adjust matching (`resolveExerciseName` in `server/ai/knowledge.ts`).
- Logging a session from a plan day prefills exercises, variants and sets from the targets and shows the target next to each exercise.
- The calendar day view lists workouts of that day and links to logging one.
- Gym later: add exercises with `modality = 'gym'` and `measurement = 'reps_weight'` (sets already store `weight_kg`); no schema change needed.

---

## Statistics (code-computed)

- `server/analytics/` (pure SQL/TS, no AI): weight (7-day averages, kg/week regression slope, change, min/max), nutrition (averages on logged days, protein g/kg, logging adherence, completed days, % of logged days within ±10% of the saved kcal / macro goal — the current goal is applied to the whole range), activities (calendar entries per category, per week, training days, longest break) and logged workouts (count, minutes, RPE).
- Exercise progress (from the workout log, warm-ups excluded): max reps, max hold, max added kg, total reps / hold seconds, volume (reps × kg), sessions — compared with the same-length previous period.
- Daily goal (`nutrition_goals`, one per person): set on the Calculator page (presets from the TDEE result, macro suggestion 1.8 g protein + 0.8 g fat per kg, carbs from the rest).
- Goal history: every save stores a version for that day (`nutrition_goal_history`, the last save of a day wins). The ±10% stat uses the goal in force on each day (days before the first version use the first one); the dashboard says how many times the goal changed in the range, and the Calculator lists recent versions.
- Dashboard: `AnalyticsSection` (7 / 28 / 90 days) with stat cards and an exercise progress table; refreshed after diary, calendar, workout or goal changes. The same numbers are the AI fact pack and tools.

---

## System page

- `/system` mirrors the SwipeStats system view: a status chip ("live · refresh every 5 s"), the AI pipeline as numbered steps with state icons (data → code analytics → fact pack / pre-fetch → provider + model → model in memory → generation → validation → save → owner approval) and model / component tags, a model list (main, fallback, xAI, other downloaded models; in use / in memory / standby / missing), a task table (model, text or JSON output, tools and max steps, temperature, pre-fetched data, where it is saved) and a side panel with Ollama, models in memory, timeouts, xAI key state and usage history.
- Data: `GET /api/system` (`server/routes/system.ts`); only `/api/tags`, `/api/ps` and `/api/version` are called, so opening the page never loads a model. Loading is explicit via the warmup button.

## Coach method notes

- `docs/coach/` (`progressions.md`, `periodization.md`, `nutrition.md`): short method rules (when to move to a harder variant, deloads, weekly volume, protein, rate of weight change, kcal adjustments), each number cited or marked as a coach rule. `server/ai/coach.ts` reads them on every request (edits apply without a restart) and drops the "Sources" list to save context.
- Per task (`coach` in `server/ai/tasks.ts`): evaluation → progressions + nutrition, cycle summary and plan adjustment → progressions + periodization, nutrition summary → nutrition; the chat reads them with the `get_coach_notes` tool. The System page lists them with the data of each task.

## AI reports

- `server/ai/tasks.ts`: one registry of AI tasks (`chat`, `evaluate`, `cycle_summary`, `nutrition_summary`, `plan_adjustment`) — tools on/off, max steps, temperature per provider, output (stream / object), what is pre-fetched, where it is saved. All tasks use the chosen provider's active model.
- Reports get **pre-fetched facts** instead of tools (`server/ai/prefetch.ts`, `server/ai/planFacts.ts`), so a small local model needs one call: evaluation = stats vs the previous period, exercise progress, workouts, plan adherence (planned vs logged sessions), notes; cycle summary = active plan targets vs best sets (range = the plan's start–end, else 28 days), cycle report, adherence; nutrition = weight trend, kcal / macros vs goal (±10%), weekly averages, previous period.
- Per-task prompts (`server/ai/prompts.ts`, answer in the UI language, fixed markdown sections). The answer, provider, model and facts are saved in `ai_reports`.

## AI plan adjustment

- `server/ai/planAdjust.ts`: the plan goes to the model with short refs (`D1` days, `E1` plan exercises), targets, best / previous best working sets in the plan cycle (or 28 days), adherence, notes and easier / harder progressions as candidates. Output: JSON schema from zod (`proposalSchema`, Ollama / xAI structured outputs) — `summary` + `changes` (`update` / `add` / `remove` / `replace`, target fields, reason).
- The server resolves refs and exercise names (exact name, else FTS5) to real ids, keeps only actual differences (before → after) and lists the rest as `dropped`. Saved as a pending proposal; **the model never writes the plan**.
- The owner ticks changes and accepts (applied in one transaction, `updated_at` must match the proposal, the previous plan is kept as `plan_before`) or rejects.

## AI chat

- UI: `ChatPage`, `Chat` component; provider switch in the chat toolbar and in Preferences (`AiSettingsCard`, with live status). The diary can still be attached to a message.
- Providers (`server/ai/provider.ts`): **xAI** Grok (`XAI_MODEL`, default `grok-4-1-fast-reasoning`) or **local** Ollama via its OpenAI-compatible API (`OLLAMA_BASE_URL`, default `http://127.0.0.1:11434`; `OLLAMA_MODEL`, default `qwen3.5:9b` — the only local model, no fallback model). Global preference `aiProvider` (until chosen: `local` when Ollama runs with the model pulled, else `xai` when `XAI_API_KEY` is set, else `local`). **No automatic fallback to xAI** — if the chosen provider is unavailable the chat shows the reason (no key / Ollama not running / `ollama pull <model>`).
- Local runtime checks (`server/ai/ollama.ts`, `server/ai/stream.ts`): before generating, `/api/ps` tells whether the model is in memory; if not, the client gets a `loading_model` SSE event and the model is loaded explicitly (`/api/generate`, empty prompt) with `OLLAMA_LOAD_TIMEOUT_MS` (90 s) — Ollama errors (e.g. out of memory) → `ollama_load_failed`, timeout → `ollama_load_timeout`. During generation an idle watchdog (`OLLAMA_IDLE_TIMEOUT_MS`, 120 s) aborts a silent model (`ollama_timeout`); a closed client connection aborts generation too. `POST /api/ai/warmup` loads the model on demand.
- Context (`server/ai/context.ts`): the server builds the system prompt — answer language from the UI, profile + a fact pack of code-computed stats (7 and 28 days), last 14 diary rows, active plan, last 5 workouts. The model is told to use these numbers, not recompute them.
- Tools (`server/ai/tools.ts`, read-only, bound to the `personId` from the URL): `get_profile`, `get_weight_trend`, `get_nutrition_summary`, `get_training_summary`, `get_exercise_progress`, `get_notes`, `get_cycle_report`, `search_exercises` (FTS5 full-text search in the library), `get_coach_notes` (coach method notes by topic), `calculate_daily_calories`. Max 5 steps (xAI) / 4 (local).
- History persisted per person in `chat_messages` with the provider + model of each answer (shown under the message); no quotas or usage tracking. No Gemini. Design notes: [LOCAL-AI.md](./LOCAL-AI.md).

---

## Import of the old Firebase export

`scripts/import-owner-export.ts` (`npm run import:owner -- …`) reads `private-export/<folder>/owner/users.json` and replaces the chosen parts (`--profile`, `--diary`, `--calendar`, `--notes`, `--all`) of one person (`--person`, default `owner`). Dry run unless `--confirm`. Never imports messages, preferences, limits, sharing or trainer data.

---

## i18n

`i18next` — `src/i18n/locales/{en,pl}/`: `admin`, `calculator`, `calendar`, `chat`, `common`, `dashboard`, `diary`, `settings`, `training`.

---

## Quality

- No automated tests (owner decision) — no Vitest/Playwright in the repo.
- Husky `pre-commit` → lint-staged (ESLint + Prettier) + `npm run typecheck` (app, node and server configs).
- `npm run validate` = typecheck + lint. No GitHub Actions workflows.

---

## Key source map

```
src/pages/           UI screens (admin/ = people dialogs, settings/, Calculator/, training/)
src/components/      Layout, sidebar + PersonSwitcher, calendar, chat, charts, training/, ui/
src/contexts/        ActivePerson, Settings, Data providers + hooks
src/lib/api/         Fetch client for the local API
server/              Hono API, SQLite access (repository.ts, training/), analytics/, ai/ (providers, tools, fact pack)
shared/              Types shared by src/ and server/
db/migrations/       SQL schema migrations (+ exercise seed)
db/seeds/            Exercise seed generator + dataset attribution
scripts/             import-owner-export.ts
```
