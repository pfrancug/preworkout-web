# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.4.0] - 2027-01-01

### Added

- `PATCH /api/people/:id/calendar/entries/:entryId` accepts an optional `date` that moves the activity to another day. An activity linked to a workout cannot be moved (400). Requests without `date` work as before.

## [0.3.1] - 2026-12-26

### Changed

- Dependency updates: react-hook-form 7.93.0, tailwindcss 4.3.5 and typescript-eslint 8.75.0.

## [0.3.0] - 2026-12-26

### Removed

- Adding more people to an account: `POST /api/people` answers 403, and the People page and person switcher are gone from the website. Existing data is kept, and no released iOS version creates people.

### Added

- `POST /api/exercises` accepts an optional `clientId` used as the exercise id, so a repeated offline create returns the existing exercise instead of a duplicate.

### Changed

- Diary patches that fill different fields of the same day merge into one record instead of being flagged as a sync conflict.
- The privacy policy and the AI app consent screen describe Apple Health data, app diagnostics and AI app access in full.

### Fixed

- The calendar opens in iOS 0.2.0 for accounts without saved activity categories: the server saves the default ones on the first read instead of answering `null`.
- A stored birth date that is outside the accepted age range no longer blocks saving the rest of the profile.
- Account deletion explicitly removes synced Apple Health data and hidden exercises, and logs every failed Apple token revocation.
- Deleting a person explicitly removes all their data instead of relying on database cascades.

## [0.2.0] - 2026-12-08

### Added

- Sync foundations for diary and calendar entries (W10): identical content arriving from two devices deduplicates to one record, and divergent content keeps both records with an explicit conflict marker instead of silently overwriting, plus a conflict-resolution endpoint to settle flagged conflicts.
- First-boot seeding of the exercise library from canonical seed files when a fresh database has no library yet; existing libraries are detected and left untouched.
- Per-person exercise collections, stored with the person's data.
- The API is also reachable under the `/api/v1` prefix, serving the same endpoints as `/api`.
- Rate limiting on the public sign-in and remote-access endpoints, improved loading states, accessible controls, and phone adaptation across the app.
- An automated Vitest test suite (144 tests in 15 files) covering migrations, sync conflicts, seeds and training paths, run as part of the release gates.
- Weekly Dependabot dependency updates.

### Changed

- Production deploys only from version tags `v*.*.*` through the release workflow (gates, build, production deploy, then the GitHub Release); pushes to `main` no longer create a production deployment.
- Local development binds to loopback by default: phone access over the local network requires the explicit `PREWORKOUT_LAN=1` opt-in, and the local owner bypass applies only to loopback (or Vite-proxied) requests or processes started with that opt-in.
- The server data layer uses direct async libSQL against the Turso primary (the embedded replica remains opt-in), after splitting the database, OAuth, repository, chat and live-workout modules behind facades with no intended behaviour change.
- Encrypted Apple refresh tokens use HKDF-SHA256 key derivation, with dual-read of legacy ciphertexts so existing sessions keep working without a forced sign-out.
- AI stays off by default everywhere (local defaults equal production: off), with all AI routes mounted through a single gated point; training plans remain gated as before.
- Dependency versions are pinned exactly, Node 26 and npm 12 are required, and the release gates run on Node 26; dependencies were updated (lucide-react, recharts, react-router-dom, FullCalendar, esbuild, GitHub Actions).
- The unused workouts export endpoint was removed.

### Fixed

- The linked plan day is now always persisted when a workout is saved, independently of the plans gate.
- An in-progress web live workout draft stays on the device and is no longer persisted to the server before an explicit save.
- Migration integrity: applied migrations record content checksums, so the applied set can be verified against the migration files.

## [0.1.0] - 2026-12-06

### Added

- Dashboard with code-computed statistics for weight, nutrition, activities and exercise progress.
- Diary with daily weight and macros, a daily kcal/macro goal, and goal history.
- Calendar with activities, notes and logged workouts.
- Calculator with TDEE and calorie targets derived from the profile.
- Training with a shared exercise library (calisthenics, gym, mobility, cardio), training plans, a workout log with editor and preview, a phone-first live workout mode, and a 3D muscle map with a volume heatmap.
- Multiple people profiles (for example for clients) with switching of the whole app to the active person; per-person data is kept separate.
- English and Polish user interface via i18n.
- Sign in with Apple on the hosted app, with per-account people, preferences and custom exercises and a shared exercise library.
- Apple Health sync API for weight and nutrition samples, hourly steps and Health workouts.
- Remote, read-only MCP access for connecting an external AI agent.
- Production deployment on Vercel from `main`: a static Vite frontend and a single Hono API function on Node 24.
- Turso/libSQL database with SQL migrations applied automatically on server start; local development and production use the same primary.
- Local development with `npm run dev:all` (Vite frontend proxying `/api` to the local Hono server), phone access over the local network, and the one-step `npm run setup:local` setup script.
- Exercise library sync and search, including local caching, typo-tolerant search and exercise aliases.

### Changed

- Production now runs on Vercel from `main` (see `docs/deploy-vercel.md`), replacing the earlier local-only shape described in older documents.
- The database is Turso/libSQL only; there is no runtime local database file (an embedded replica is opt-in).
- Hosted sign-in is Sign in with Apple only; password login is disabled and old password sessions are no longer accepted.
- Training plans are gated (`PLANS_IN_USE = false`): plans can be viewed, created and edited, with no log-from-plan, workout-plan linking, plan targets or AI plan features.
- AI features are temporarily off in production: the Vercel frontend build sets `VITE_AI_ENABLED` to `false`, so AI UI is not shown; a custom AI agent can still be connected via MCP.
