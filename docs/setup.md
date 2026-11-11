# Development Environment Setup

Local development is Vite + a Node API server (`server/`) on this machine, talking to the **same Turso database** as the Vercel production deploy. Put `DATABASE_URL` and `DATABASE_TOKEN` in `.env` (never commit or print them). The only local-only switch is the AI provider (Ollama vs xAI). The hosted app is password-protected (`APP_PASSWORD`).

## Prerequisites

- **Node.js** (v24+)
- **npm** (comes with Node.js)

## Initial Setup

```bash
npm install
```

This installs all dependencies **and** sets up Husky git hooks (via the `prepare` script).

## One-step local setup (Windows)

In PowerShell quote the separator (`'--'`), otherwise PowerShell drops it and npm rejects the flags.

`scripts/setup-local.ps1` does the manual steps below in one go and can be run again at any time (it only changes what is missing):

```powershell
npm run setup:local                                   # install, context, model check, .env, DB backup, start
npm run setup:local '--' -PullMissing -Open             # also pull missing models and open /system
npm run setup:local '--' -RemoveXaiKey -Warmup -Open    # clear a stale xAI key, load the model now
pwsh -ExecutionPolicy Bypass -File scripts/setup-local.ps1 -NoStart   # without npm
```

| Step | What it does                                                                                                                                                                                                                                                                                             |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | `npm install` (skip: `-SkipInstall`)                                                                                                                                                                                                                                                                     |
| 2    | Sets the user environment variables `OLLAMA_CONTEXT_LENGTH` (`-ContextLength`, default 8192), `OLLAMA_FLASH_ATTENTION=1` and `OLLAMA_KV_CACHE_TYPE` (`-KvCacheType`, default `q8_0`, keeps `qwen3.5:9b` at 100% GPU on 8 GB); restarts the Ollama app only when a value changed or with `-RestartOllama` |
| 3    | Checks the local model `qwen3.5:9b` (`-Model`) via `/api/tags`; pulls it only with `-PullMissing`                                                                                                                                                                                                        |
| 4    | Creates `.env` from `.env.example` if missing and sets `OLLAMA_MODEL` and removes a leftover `OLLAMA_FALLBACK_MODEL` line (backs up `.env` to `.env.backup-<time>` before a change; other values are never printed)                                                                                      |
| 5    | `-RemoveXaiKey`: empties `XAI_API_KEY` after the `.env` backup (then the local model is the default)                                                                                                                                                                                                     |
| 6    | If a leftover `data/preworkout.sqlite` file exists, copies it to `data/preworkout.backup-<time>.sqlite` (new name every run; skip: `-SkipBackup`). This file is not the runtime database.                                                                                                                |
| 7    | `-Warmup`: loads the main model into GPU memory now (off by default)                                                                                                                                                                                                                                     |
| 8    | Starts `npm run dev:all` in a new window unless it already runs (`-NoStart` to skip); `-Open` opens `http://localhost:5173/system`                                                                                                                                                                       |

At the end it lists what is still to do (e.g. Ollama not running, model missing). Output is bilingual (PL / EN, ASCII only so it reads the same in Windows PowerShell 5.1 and PowerShell 7).

## Environment Variables

Copy `.env.example` to `.env` in the project root (git-ignored; `.env.local` also works):

```env
XAI_API_KEY=            # xAI Grok key (only for the xAI provider)
# OLLAMA_BASE_URL=http://127.0.0.1:11434   # local AI (Ollama)
# OLLAMA_MODEL=qwen3.5:9b
# OLLAMA_LOAD_TIMEOUT_MS=90000   # max model load time before the chat gives up
# OLLAMA_IDLE_TIMEOUT_MS=120000  # max silence while generating
# OLLAMA_REASONING_EFFORT=none   # thinking of qwen3.5: none (default) | low | medium | high | default
# XAI_MODEL=grok-4.7                    # optional xAI model (default grok-4.7)
# DATABASE_URL=libsql://...
# DATABASE_TOKEN=
# AI_PROVIDER=local   # local Ollama; on Vercel the provider is always xAI
# API_PORT=3001                          # optional
```

## Local AI (optional)

The chat can use a local model instead of xAI (switch in the chat toolbar or **Settings → Preferences → AI assistant**):

1. Install [Ollama](https://ollama.com) and keep it running (`ollama serve` or the tray app).
2. Pull the model: `ollama pull qwen3.5:9b`. It is the only local model (no fallback model): if it is not pulled, the local provider is unavailable.
3. Context size is set on the Ollama side (the OpenAI-compatible API cannot change it): e.g. set the environment variable `OLLAMA_CONTEXT_LENGTH=8192` before starting Ollama. On an 8 GB GPU also set `OLLAMA_FLASH_ATTENTION=1` and `OLLAMA_KV_CACHE_TYPE=q8_0`, otherwise `qwen3.5:9b` spills ~12% to the CPU at 8192 (the setup script does this).
4. The first request loads the model into memory (the chat shows "Loading model…"). A load that fails (e.g. not enough GPU memory) or takes longer than `OLLAMA_LOAD_TIMEOUT_MS` (90 s) stops with a clear message; so does a model that stays silent for `OLLAMA_IDLE_TIMEOUT_MS` (120 s).
   Reasoning models (qwen3.5) think before answering; `OLLAMA_REASONING_EFFORT` (default `none`) turns that off for speed (measured: qwen3.5:9b ~80-115 s of thinking before a report vs ~2 s for a short answer without it). Set `low` / `medium` / `high` or `default` to let the model think.
5. `GET /api/ai/status` (or the Preferences card, or the **System** page `/system`) shows whether Ollama is reachable and the model is pulled. There is no automatic fallback to xAI.
6. Compare models later on your own data: `npm run compare:models '--' [--models qwen3.5:9b,other:tag] [--xai] [--only chat-weight,report-evaluate]` (scenarios in `scripts/model-scenarios.json`; writes `data/model-comparison-<time>.md` for manual rating; loads each model on the GPU in turn). Results so far: [research/model-comparison.md](./research/model-comparison.md). What the local AI uses and the licenses: [LOCAL-AI.md](./LOCAL-AI.md).

## Running

```bash
npm run dev:all
```

Starts both processes:

| Process    | Script               | URL                                                  |
| ---------- | -------------------- | ---------------------------------------------------- |
| Frontend   | `npm run dev`        | `http://localhost:5173` (LAN: `http://<PC-IP>:5173`) |
| API server | `npm run dev:server` | `http://127.0.0.1:3001/api`                          |

Vite proxies `/api` to the API server (`API_PORT`, default `3001`). The server binds to `127.0.0.1` only and has no authentication.

## Phone on the local network

`npm run dev` / `npm run dev:all` work like SwipeStats: Vite listens on all interfaces (`server.host: true`, port `5173`), so a phone in the same Wi-Fi can open the app. On start Vite prints `Phone (same Wi-Fi …): http://192.168.x.x:5173` — open that on the phone. Virtual adapters (Hyper-V `vEthernet`, WSL, Docker) are skipped in that line; Vite's own `Network:` list still shows them. Localhost only: `npx vite --host localhost` (plus `npm run dev:server`).

- The API stays on `127.0.0.1:3001`; the phone reaches it only through Vite's `/api` proxy (the frontend uses relative `/api` URLs). Ollama / xAI calls stay on the PC (server side).
- Host check: Vite accepts IP addresses; a hostname (e.g. `my-pc.local`) is rejected unless added to `server.allowedHosts` — use the IP.
- Windows Firewall: on the first start Windows may ask whether Node.js can accept connections — allow **Private networks** only. The Wi-Fi itself must be set to Private (Settings → Network & internet → Wi-Fi → network properties → Private network); on a Public profile the phone is blocked unless Node.js is allowed on Public networks too (not recommended: that also opens it in cafés / hotels).
- **No authentication**: anyone on the same network can read and change all data (and use the AI provider) while the dev server runs. Use it on a home network only and stop it when you leave (or start Vite with `--host localhost`).
- Plain HTTP on a LAN IP is not a secure context: `crypto.randomUUID`, clipboard, service workers, push / notifications and installing as a PWA are unavailable there. The app does not use service workers, a PWA manifest or the clipboard; new ids fall back to `crypto.getRandomValues` (`src/lib/id.ts`). "Add to home screen" works only as a plain bookmark.
- Hot reload works on the phone too (WebSocket to the same host).

## Database

- Database: Turso / libSQL. Required in `.env`: `DATABASE_URL` and `DATABASE_TOKEN` (same values as the Vercel project). An optional `DATABASE_REPLICA_PATH` pins the embedded replica file; otherwise a file in the OS temp directory is used.
- Schema: SQL migrations in `db/migrations/`, applied automatically on server start (tracked in the `schema_migrations` table).
- A leftover `data/preworkout.sqlite` is not used at runtime. `npm run setup:local` will copy it to a new `data/preworkout.backup-<time>.sqlite` if the file is still there. `npm run dev:server` applies new Turso migrations as soon as it restarts — the same schema as production.
- The owner is the fixed row `people.id = 'owner'`; all owner data is keyed by it.

## NPM Scripts

| Script                   | Command                              | Description                                              |
| ------------------------ | ------------------------------------ | -------------------------------------------------------- |
| `npm run dev`            | `vite`                               | Frontend dev server (`:5173`)                            |
| `npm run dev:server`     | `tsx watch server/index.ts`          | API server on `:3001` (Turso / libSQL)                   |
| `npm run dev:all`        | `concurrently … dev dev:server`      | Both in parallel                                         |
| `npm run start:server`   | `tsx server/index.ts`                | API server without watch                                 |
| `npm run build`          | `tsc -b && vite build`               | Production frontend build                                |
| `npm run preview`        | `vite preview`                       | Preview build (proxies `/api` too)                       |
| `npm run setup:local`    | `pwsh … scripts/setup-local.ps1`     | One-step local setup (see above)                         |
| `npm run import:owner`   | `tsx scripts/import-owner-export.ts` | Import the old Firebase export (see below)               |
| `npm run compare:models` | `tsx scripts/compare-models.ts`      | Compare models on real data (loads models; read-only DB) |
| `npm run typecheck`      | `tsc --noEmit` (app, node, server)   | Type checking (no emit)                                  |
| `npm run lint`           | `eslint . --fix`                     | Lint and auto-fix                                        |
| `npm run format`         | `prettier --write .`                 | Format all files                                         |
| `npm run validate`       | `typecheck && lint`                  | Full static check                                        |

There are no automated tests (owner decision). The Husky `pre-commit` hook runs lint-staged (ESLint + Prettier on staged files) and `npm run typecheck`.

## Importing the old Firebase export

```bash
npm run import:owner -- --all                        # dry run
npm run import:owner -- --profile --diary --calendar --notes --confirm
```

Reads `private-export/<folder>/owner/users.json` (newest folder by default, or `--dir <path>`) and replaces the selected parts of one person (`--person <id>`, default `owner`) in a single transaction. Nothing is written without `--confirm`. Messages, preferences, limits and trainer data are never imported.
