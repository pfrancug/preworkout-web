# PreWorkout — Feature Map

Rough overview of what the app does **today**, based on the current codebase. For setup/run instructions see [setup.md](./setup.md). High-level marketing summary lives in [readme.md](../readme.md). Migration checklist: [`todo.md`](../todo.md).

## Target direction (planned rewrite)

Not implemented yet — decisions locked in `todo.md`:

- **Local-only** desktop tool (Vite + local Node API + SQLite file on disk). No Vercel deploy, no Capacitor/mobile.
- **No auth** — drop Google Sign-In, auth providers/guards, and API token checks (including `/api/ai/grok`).
- **No Firebase** — after a full Admin SDK export of the owner’s data, remove Auth/RTDB/SDKs/rules/emulators/env/secrets.
- **People, not accounts** — owner profile stays; admin manages locally created clients in SQLite.
- **AI chat** for the owner only: history in SQLite; no quotas / `messageSends` / limit modes.
- Drop trainer/sharing, settings data export-import UI, account deletion, privacy/ToS pages.

The sections below still describe the **current** multi-user Firebase/Vercel app until the rewrite lands.

---

## Pages / screens

Routing is in `src/AppRoutes.tsx`. Nav labels/paths are in `src/components/AppSidebar.tsx` and `src/components/AuthenticatedLayout.tsx`.

### Unauthenticated

| Route | Page | Notes |
| --- | --- | --- |
| `/login` | `LoginPage` | Google Sign-In only |
| `/privacy` | `PrivacyPage` | Also reachable when logged in |
| `/terms` | `TermsPage` | Also reachable when logged in |

### Core (any signed-in user)

| Route | Page | Purpose |
| --- | --- | --- |
| `/`, `/dashboard` | `MainPage` | Charts / today overview (`TodayPanel`, spark charts) |
| `/diary` | `DiaryPage` | Daily weight + macros table |
| `/calendar` | `CalendarPage` | FullCalendar: activities, notes, training sessions |
| `/calculator` | `CalculatorPage` | TDEE / calorie targets from profile |
| `/chat` | `ChatPage` | AI assistant (also openable as sidebar panel) |
| `/settings` | redirect | → `/settings/profile` |
| `/settings/profile` | `ProfileSettingsPage` | Name, age, height, sex, avatar |
| `/settings/categories` | `CategoriesSettingsPage` | Custom activity categories |
| `/settings/preferences` | `PreferencesSettingsPage` | UI prefs, language, calendar default, hide connection section |
| `/settings/data` | `DataSettingsPage` | Export / import JSON, delete data, delete account |

### Trainer / trainee

| Route | Page | Access |
| --- | --- | --- |
| `/trainer/connection` | `TrainerConnectPage` | Connect via invite code (trainee) or manage link |
| `/trainer/sessions` | `TrainerSessionsPage` | Shared training sessions + packages/payments |
| `/trainer/sharing` | `TrainerSharingPage` | Trainee toggles diary/calendar sharing |
| `/trainer/invites` | `TrainerInvitesPage` | Trainer-only (`TrainerRoute` + `isTrainer` claim) |
| `/trainer/connected` | `TrainerConnectedPage` | Trainer’s connected trainees |
| `/trainer/:traineeId` | `TraineeViewPage` | Trainer read-only view of trainee diary/calendar |
| `/invite`, `/trainer/connect`, `/settings/trainer` | redirects | Legacy paths → connection |

### Admin

| Route | Page | Access |
| --- | --- | --- |
| `/admin` | `AdminPage` | `admin` custom claim; user directory, AI limit modes, usage stats, set/revoke trainer |

---

## Auth & roles

- **Provider:** Firebase Auth, Google Sign-In popup (`src/firebase/auth.ts`).
- **Client state:** `AuthProvider` / `AuthContext` — `user`, `isAdmin`, `isTrainer` from ID token custom claims (`admin`, `trainer`).
- **On login:** writes/updates `userDirectory/{uid}` (email, displayName on first login, lastLogin).
- **Claims scripts:** `scripts/set-admin.ts`, `scripts/set-trainer.ts` (Firebase Admin SDK + service account).
- **API claim toggle:** `POST /api/admin/set-trainer` (admin-only; Node runtime via `firebase-admin`).
- **Roles in practice:**
  - **User (trainee):** own data; optional trainer link; AI chat with daily limits.
  - **Trainer:** claim + `userDirectory/{uid}/isTrainer`; invites, connected clients, trainee view, session management.
  - **Admin:** claim; `/admin` panel; can set limit modes and trainer flags.

Gate: unauthenticated users only see login/privacy/terms. Authenticated layout wraps everything else (`AuthenticatedLayout`).

---

## Data model (Firebase Realtime Database)

Client access layer: `src/firebase/*` (barrel `database.ts`). Security: `database.rules.json`. Project id in `.firebaserc` (`pre-workout-41590`).

### Top-level collections

| Path | Purpose |
| --- | --- |
| `users/{userId}/…` | Per-account app data |
| `userDirectory/{userId}` | Directory + analytics (`email`, `displayName`, `lastLogin`, `isTrainer`, `messageSends/{YYYY-MM}/{DD}`) |
| `trainerConnections/{connectionId}` | Trainer↔trainee links (status, inviteCode, note, …) |
| `trainerInvites/{inviteCode}` | Pending invite → connection |
| `trainingSessions/{connectionId}/{sessionId}` | Sessions, payment status, optional `packageId` |

### Per-user subtree (`users/{userId}`)

| Key | Module | Contents |
| --- | --- | --- |
| `settings` | `settings.ts` | Profile: name, age, height, sex, avatarUrl |
| `preferences` | `settings.ts` | sidebar/chat open, language (`en`/`pl`), calendar view, `hideConnectionSection` |
| `sharingPreferences` | `settings.ts` | `shareCalendarActivities`, `shareDiary` |
| `data` | `diary.ts` | Diary rows (`IRowData`: date, weight, macros, completed) |
| `calendarEntries` | `calendar.ts` | Date → entry map (activity/custom, times, note) |
| `calendarNotes` | `calendar.ts` | Date → note string |
| `activityCategories` | `activity-categories.ts` | Custom categories (+ seed/init) |
| `messages` | `messages.ts` | AI chat history (`role`, `parts`, optional `attachedDataset`) |
| `limits` | `message-limits.ts` / `admin.ts` | `{ mode: 'disabled' \| 'limited' \| 'unlimited' }` (admin-writable) |
| `trainerId`, `trainerConnectionId` | `trainer.ts` | Active link pointers for trainee |

Bulk load/import/delete: `src/firebase/user-management.ts` (`loadAllUserData`, `importAllUserData`, `deleteAllUserData` — GDPR-style anonymize of directory PII, soft-delete connections).

One-off RTDB migrations (historical): `migrations/001-*.ts` … `006-remove-trainer-calendar.ts`.

---

## API endpoints (Vercel)

Configured via `api/` + `vercel.json` SPA rewrites.

| Endpoint | File | Runtime | Behavior |
| --- | --- | --- | --- |
| `POST /api/ai/grok` | `api/ai/grok.ts` | Edge | Verify Firebase JWT (`api/lib/verify-token.ts` / jose JWKS), enforce daily message limit (`api/lib/check-message-limit.ts`), stream Grok (`grok-4-1-fast-reasoning`) via AI SDK + `calculate_daily_calories` tool |
| `POST /api/admin/set-trainer` | `api/admin/set-trainer.ts` | Node (`@vercel/node`) | Admin-only; set/clear `trainer` custom claim |

Env (see `.env.example`): all `VITE_FIREBASE_*`, `XAI_API_KEY`, `FIREBASE_SERVICE_ACCOUNT`. Local API: `npm run dev:api`.

**Note:** Only Grok (xAI) is wired. There is no Gemini provider in the current code.

---

## AI chat & quotas

- UI: `ChatPage`, `Chat` component; history persisted under `users/{uid}/messages`.
- Daily limit default: **25** messages/day when mode is `limited` (enforced in RTDB rules on `userDirectory/.../messageSends` and by the Edge handler before streaming).
- Modes (`users/{uid}/limits.mode`): `limited` (default), `unlimited`, `disabled` (chat blocked). Admin sets via `/admin`.
- Client helpers: `src/firebase/message-limits.ts` (`isMessageLimitReached`, `getRemainingMessages`, `loadChatLimitStatus`).
- Admin analytics: aggregates `messageSends` (`getUserUsageStats` in `admin.ts`).

---

## Sharing (trainer ↔ trainee)

- Trainee sets `sharingPreferences` (`TrainerSharingPage` / preferences helpers).
- Rules allow trainer read of diary (`data`) and calendar (`calendarEntries` / `calendarNotes`) only when linked and corresponding share flag is true.
- Activity categories: trainer can read/write trainee categories when linked.
- Sessions/packages/payments: `TrainingSessions` + `training-sessions.ts` (statuses, payment, package grouping).

---

## Export / import / account deletion

All on `/settings/data` (`DataSettingsPage`):

- **Export:** `loadAllUserData` → download `preworkout-data-YYYY-MM-DD.json`.
- **Import:** validate (`src/lib/validate-import`) → `importAllUserData` → reload.
- **Delete data:** `deleteAllUserData` (keeps anonymized `messageSends`).
- **Delete account:** reauth Google → delete RTDB data → `deleteUser` (Firebase Auth).

Privacy / ToS pages: `PrivacyPage`, `TermsPage` (+ i18n `legal.json`); linked from login and data settings.

---

## i18n

`i18next` — `src/i18n/locales/{en,pl}/` namespaces: `admin`, `auth`, `calculator`, `calendar`, `chat`, `common`, `dashboard`, `diary`, `legal`, `sessions`, `settings`, plus trainer-related strings in those packs.

---

## Tests & quality

| Kind | Location / command |
| --- | --- |
| Unit (Vitest) | `src/**/*.test.tsx?`, `api/**/*.test.ts`, `tests/database-rules.test.ts` — `npm test` |
| E2E (Playwright) | `e2e/*.spec.ts` — needs Firebase emulators; `npm run test:e2e` |
| Hooks | Husky `.husky/pre-commit` → lint-staged + `typecheck` (does **not** run tests) |
| Validate | `npm run validate` = typecheck + lint + unit tests |

Emulators: `firebase.json` / `npm run firebase:emulators` (Auth `:9099`, RTDB `:9000`, UI `:4000`). `.env.test` + `VITE_USE_EMULATORS`.

There are **no** GitHub Actions workflow YAMLs under `.github/` (only Copilot instructions/prompts).

---

## Deploy & related docs (current)

- **Frontend + API today:** Vercel (`vercel.json`). **Planned:** remove Vercel; run Vite + local Node server with SQLite on disk only.
- **Database rules today:** `npm run firebase:deploy:rules`. **Planned:** remove Firebase entirely after owner export.
- **PWA-ish UX today:** `IOSInstallPrompt`; readme mentions PWA. **Planned:** local desktop only — drop Capacitor plan (`docs/TODO-capacitor-mobile.md` to delete) and mobile/PWA framing.
- **Dev setup:** `docs/setup.md` (will be rewritten for local SQLite + `.env` with AI keys only).

---

## Key source map (quick)

```
src/pages/           UI screens
src/components/      Layout, sidebar, calendar, chat, training sessions
src/contexts/        Auth, Settings, Data
src/firebase/        RTDB + Auth client
api/                 Vercel serverless (AI + admin)
scripts/             set-admin / set-trainer
migrations/          One-off Firebase data migrations
e2e/, tests/         Playwright + rules tests
database.rules.json  Security rules
```
