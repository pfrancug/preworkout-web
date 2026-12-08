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
 * re-run migrations).
 */
import { getRequestListener } from '@hono/node-server';
import { join } from 'node:path';

import { createApp } from './app.ts';
import { openDatabase } from './db.ts';

process.env.AI_ENABLED ??= 'false';
process.env.MIGRATIONS_DIR ??= join(import.meta.dirname, 'migrations');
process.env.SEEDS_DIR ??= join(import.meta.dirname, 'seeds');

type Listener = ReturnType<typeof getRequestListener>;

let listenerPromise: Promise<Listener> | null = null;

const getListener = (): Promise<Listener> => {
  listenerPromise ??= (async () => {
    const opened = await openDatabase();
    if (opened.applied.length > 0) {
      console.log(`Applied migrations: ${opened.applied.join(', ')}`);
    }
    if (opened.seededLibrary) {
      console.log('Seeded exercise library from db/seeds (first boot).');
    }

    return getRequestListener(
      createApp(opened.client, {
        beforeRequest: opened.sync,
        syncNow: opened.syncNow,
      }).fetch,
    );
  })();

  return listenerPromise;
};

export default async (
  ...args: Parameters<ReturnType<typeof getRequestListener>>
) => (await getListener())(...args);
