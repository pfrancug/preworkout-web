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

const { client, path, applied, seededLibrary, sync, syncNow } =
  await openDatabase();

const app = createApp(client, { beforeRequest: sync, syncNow });

const port = Number(process.env.API_PORT ?? 3001);
// The API binds to loopback only, even in LAN mode: phones reach it through
// the Vite proxy (PREWORKOUT_LAN=1 in vite.config.ts), never directly.
const hostname = process.env.API_HOST ?? '127.0.0.1';

const server = serve({ fetch: app.fetch, port, hostname }, (info) => {
  console.log(`Database: ${path}`);
  if (applied.length > 0) {
    console.log(`Applied migrations: ${applied.join(', ')}`);
  }
  if (seededLibrary) {
    console.log('Seeded exercise library from db/seeds (first boot).');
  }
  console.log(`API listening on http://${hostname}:${info.port}/api`);
  if (process.env.PREWORKOUT_LAN === '1') {
    console.warn(
      'WARNING: PREWORKOUT_LAN=1 - local-dev owner bypass is also active for ' +
        'requests proxied by Vite from the LAN. Local dev has NO login and ' +
        'reaches the production Turso database: home network only, stop the ' +
        'dev server when you leave. The API itself still binds loopback only.',
    );
  }
});

const shutdown = () => {
  server.close();
  client.close();
  process.exit(0);
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
