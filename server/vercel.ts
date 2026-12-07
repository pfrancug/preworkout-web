/**
 * Vercel function entry (bundled by `scripts/build-vercel.mjs` into
 * `.vercel/output/functions/api.func`). Same Hono app as the local server,
 * backed by Turso (`DATABASE_URL` + `DATABASE_TOKEN`) over a direct
 * (non-replica) connection, so cold starts do not download the database
 * and count against the monthly Embedded Syncs quota. AI is off unless
 * `AI_ENABLED=true`; when on,
 * the provider is xAI (never Ollama).
 *
 * The libsql client is reused on a warm function (opening per request would
 * re-run migrations). wrapLibsql recycles the HTTP client after idle time
 * and reconnects on dropped keep-alive / Hrana errors.
 */
import type { IOpenedDatabase } from './db.ts';

import { getRequestListener } from '@hono/node-server';
import { join } from 'node:path';

import { createApp } from './app.ts';
import { openDatabase } from './db.ts';

process.env.AI_ENABLED ??= 'false';
process.env.DB_DRIVER ??= 'libsql';
process.env.MIGRATIONS_DIR ??= join(import.meta.dirname, 'migrations');

let opened: IOpenedDatabase | null = null;
let listener: ReturnType<typeof getRequestListener> | null = null;

const getListener = () => {
  if (!listener) {
    opened = openDatabase();
    if (opened.applied.length > 0) {
      console.log(`Applied migrations: ${opened.applied.join(', ')}`);
    }
    listener = getRequestListener(
      createApp(opened.db, opened.client, {
        beforeRequest: opened.sync,
        syncNow: opened.syncNow,
      }).fetch,
    );
  }

  return listener;
};

export default (...args: Parameters<ReturnType<typeof getRequestListener>>) =>
  getListener()(...args);
