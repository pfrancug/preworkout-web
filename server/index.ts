/**
 * Local API server: AI chat (xAI or local Ollama) + Turso-backed CRUD and analytics.
 * Runs on this machine only (binds to 127.0.0.1); Vite proxies `/api` here.
 *
 *   npm run dev:server   # tsx watch server/index.ts
 */
import { serve } from '@hono/node-server';

import { createApp } from './app.ts';
import { openDatabase } from './db.ts';
import { loadEnv } from './env.ts';

loadEnv();

const { db, path, applied, sync, syncNow } = openDatabase();

const app = createApp(db, { beforeRequest: sync, syncNow });

const port = Number(process.env.API_PORT ?? 3001);
const hostname = process.env.API_HOST ?? '127.0.0.1';

const server = serve({ fetch: app.fetch, port, hostname }, (info) => {
  console.log(`Database: ${path}`);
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
