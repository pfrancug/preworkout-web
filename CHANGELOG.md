# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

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
