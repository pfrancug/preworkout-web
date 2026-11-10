# Development Environment Setup

The app runs **only on this machine**: Vite frontend + a local Node API server (`server/`) with a SQLite file on disk. No Firebase, no Vercel, no login.

## Prerequisites

- **Node.js** (v24+)
- **npm** (comes with Node.js)

## Initial Setup

```bash
npm install
```

This installs all dependencies (including the native `better-sqlite3` binary) **and** sets up Husky git hooks (via the `prepare` script).

## Environment Variables

Copy `.env.example` to `.env` in the project root (git-ignored; `.env.local` also works):

```env
XAI_API_KEY=            # xAI Grok key for the AI chat
# SQLITE_PATH=./data/preworkout.sqlite   # optional
# API_PORT=3001                          # optional
```

## Running

```bash
npm run dev:all
```

Starts both processes:

| Process    | Script               | URL                         |
| ---------- | -------------------- | --------------------------- |
| Frontend   | `npm run dev`        | `http://localhost:5173`     |
| API server | `npm run dev:server` | `http://127.0.0.1:3001/api` |

Vite proxies `/api` to the API server (`API_PORT`, default `3001`). The server binds to `127.0.0.1` only and has no authentication.

## Database

- File: `SQLITE_PATH`, default `data/preworkout.sqlite` (the `data/` directory is git-ignored and created on first start).
- Schema: SQL migrations in `db/migrations/`, applied automatically on server start (tracked in the `schema_migrations` table).
- Backup: stop the server and copy the `.sqlite` file (plus `-wal` / `-shm` if present).
- The owner is the fixed row `people.id = 'owner'`; all owner data is keyed by it.

## NPM Scripts

| Script                 | Command                              | Description                                |
| ---------------------- | ------------------------------------ | ------------------------------------------ |
| `npm run dev`          | `vite`                               | Frontend dev server (`:5173`)              |
| `npm run dev:server`   | `tsx watch server/index.ts`          | API + SQLite server (`:3001`)              |
| `npm run dev:all`      | `concurrently … dev dev:server`      | Both in parallel                           |
| `npm run start:server` | `tsx server/index.ts`                | API server without watch                   |
| `npm run build`        | `tsc -b && vite build`               | Production frontend build                  |
| `npm run preview`      | `vite preview`                       | Preview build (proxies `/api` too)         |
| `npm run import:owner` | `tsx scripts/import-owner-export.ts` | Import the old Firebase export (see below) |
| `npm run typecheck`    | `tsc --noEmit` (app, node, server)   | Type checking (no emit)                    |
| `npm run lint`         | `eslint . --fix`                     | Lint and auto-fix                          |
| `npm run format`       | `prettier --write .`                 | Format all files                           |
| `npm run validate`     | `typecheck && lint`                  | Full static check                          |

There are no automated tests (owner decision). The Husky `pre-commit` hook runs lint-staged (ESLint + Prettier on staged files) and `npm run typecheck`.

## Importing the old Firebase export

```bash
npm run import:owner -- --all                        # dry run
npm run import:owner -- --profile --diary --calendar --notes --confirm
```

Reads `private-export/<folder>/owner/users.json` (newest folder by default, or `--dir <path>`) and replaces the selected parts of one person (`--person <id>`, default `owner`) in a single transaction. Nothing is written without `--confirm`. Messages, preferences, limits and trainer data are never imported.
