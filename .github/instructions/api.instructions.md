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
  db.ts            # better-sqlite3 connection, pragmas, SQL migration runner
  repository.ts    # SQL for people, diary, calendar, chat — one function per operation
  training/        # SQL for exercises, plans, workouts (exercises.ts, plans.ts, workouts.ts)
  routes/data.ts   # REST CRUD: /api/preferences, /api/people/:personId/...
  routes/training.ts # /api/exercises + /api/people/:personId/{plans,workouts} (zod-validated)
  routes/ai.ts     # GET /api/ai/status, POST /api/people/:personId/ai/chat (SSE stream)
  routes/analytics.ts # GET /api/people/:personId/analytics/{summary,exercises,cycle}
  ai/              # provider.ts (xAI / Ollama), tools.ts (person-scoped read-only tools), context.ts (fact pack)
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
- **Streaming**: `Content-Type: text/event-stream`, `data: {"text": ...}\n\n` chunks, end with `data: [DONE]\n\n`; errors after the stream started are sent as `data: {"error": ...}`
- **Validate inputs**: types, date format (`YYYY-MM-DD`), payload size for AI requests (100 KB)
