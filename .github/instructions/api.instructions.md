---
applyTo: 'server/**'
description: 'Use when creating or modifying the local API server (Hono + SQLite). Covers structure, routes, validation, streaming.'
---

# Local API Server

Runs on the owner's machine only (`127.0.0.1`, default port `3001`); Vite proxies `/api` to it. **No auth, no rate limits.**

## File Structure

```
server/
  index.ts         # Entry: loadEnv(), openDatabase(), mount routes under /api
  env.ts           # Loads .env.local / .env from the project root
  db.ts            # Turso / libSQL connection, pragmas, SQL migration runner
  repository.ts    # SQL for people, diary, calendar, chat — one function per operation
  training/        # SQL for exercises, plans, workouts, plan proposals (exercises.ts, plans.ts, workouts.ts, proposals.ts)
  drafts/          # SQL for unsaved editor drafts
  routes/data.ts   # REST CRUD: /api/preferences, /api/people/:personId/...
  routes/training.ts # /api/exercises + /api/people/:personId/{plans,workouts} (zod-validated)
  routes/ai.ts     # GET /api/ai/status, POST /api/ai/warmup, POST /api/people/:personId/ai/chat (SSE stream)
  routes/reports.ts, proposals.ts, quickLog.ts # AI reports, plan adjustment proposals, quick log (SSE)
  routes/drafts.ts, system.ts # editor drafts, GET /api/system
  routes/analytics.ts # GET /api/people/:personId/analytics/{summary,exercises,cycle}
  ai/              # provider.ts (xAI / Ollama), tasks.ts (per-task settings), prompts.ts, tools.ts (person-scoped read-only tools), context.ts (fact pack), prefetch.ts, planAdjust.ts, quickLog.ts, knowledge.ts (exercise search / name resolution), coach.ts
  analytics/       # deterministic stats (weight, nutrition, training, exercise progress)
  tools.ts         # AI SDK tools (calculate_daily_calories)
shared/types.ts    # Types shared with the frontend
shared/training.ts # zod schemas + types for exercises, plans, workouts
```

## Key Rules

- **Arrow functions only**, named exports
- **Imports**: relative with `.ts` extension (`'./db.ts'`), types from `../shared/types.ts`
- **SQL only in `repository.ts` / `training/*.ts`**; routes validate input and call repository functions
- **Multi-row writes in `db.transaction()`**
- **Responses**: JSON for reads, `204` for writes without a body, `{ error }` with a 4xx/5xx status on failure; unknown `personId` → `404`
- **Streaming**: `Content-Type: text/event-stream` via `aiSseResponse` (`server/ai/stream.ts`): `meta`, optional `loading_model`, `data: {"text": ...}\n\n` chunks, an optional final result event (`report`, `proposal`, `quickLog`), end with `data: [DONE]\n\n`; errors after the stream started are sent as `data: {"error": ...}`
- **Validate inputs**: zod schemas from `shared/`, date format (`YYYY-MM-DD`), payload size for AI requests (100 KB); model output (JSON) is validated by code before anything is saved
- **Migrations**: a running `dev:server` applies new migrations on restart — back up `data/preworkout.sqlite` under a new name first
