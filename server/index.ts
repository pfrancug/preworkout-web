/**
 * Local API server: AI chat (xAI or local Ollama) + SQLite-backed CRUD and analytics.
 * Runs on this machine only (binds to 127.0.0.1); Vite proxies `/api` here.
 *
 *   npm run dev:server   # tsx watch server/index.ts
 */
import { serve } from '@hono/node-server';
import { Hono } from 'hono';

import { openDatabase } from './db.ts';
import { loadEnv } from './env.ts';
import { createAiRoutes } from './routes/ai.ts';
import { createDataRoutes } from './routes/data.ts';
import { createSystemRoutes } from './routes/system.ts';
import { createExerciseRoutes } from './routes/training.ts';

loadEnv();

const { db, path, applied } = openDatabase();

const app = new Hono().basePath('/api');

app.get('/health', (c) => c.json({ ok: true }));
app.route('/', createAiRoutes());
app.route('/', createDataRoutes(db));
app.route('/', createExerciseRoutes(db));
app.route('/', createSystemRoutes(db));

app.onError((err, c) => {
  console.error(err);

  return c.json({ error: err.message || 'Internal server error' }, 500);
});

const port = Number(process.env.API_PORT ?? 3001);
const hostname = process.env.API_HOST ?? '127.0.0.1';

const server = serve({ fetch: app.fetch, port, hostname }, (info) => {
  console.log(`SQLite: ${path}`);
  if (applied.length > 0) {
    console.log(`Applied migrations: ${applied.join(', ')}`);
  }
  console.log(`API listening on http://${hostname}:${info.port}/api`);
});

const shutdown = () => {
  server.close();
  db.close();
  process.exit(0);
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
