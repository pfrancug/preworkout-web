import type { Client, Config } from '@libsql/client';

import { createClient as createHttpClient } from '@libsql/client/http';
import { mkdirSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { migrateAndSeed } from './db-migrate.ts';
import { projectRoot } from './env.ts';
import { retryIfTransient } from './sqliteErrors.ts';

/**
 * The app talks to SQLite through the direct async `@libsql/client`.
 * Local dev and Vercel both use Turso (`DATABASE_URL` + `DATABASE_TOKEN`).
 * Remote URLs (`libsql://`, `https://`, `http://`) open a direct connection
 * to the Turso primary by default. That avoids Turso "Embedded Syncs"
 * (page-level replica traffic, billed in GB / month): on Vercel the replica
 * lived in /tmp, so every cold start downloaded the whole database, and
 * `scripts/backup-data.ts` did the same for each snapshot.
 * Set `DATABASE_EMBEDDED_REPLICA=1` to opt back into a local replica file
 * (keep `DATABASE_REPLICA_PATH` on a persistent file); the client then reads
 * and writes the replica and `syncNow`/`sync` pull from the primary.
 * `file:` URLs open a plain local libSQL file (scripts and tests only),
 * and `:memory:` opens an in-memory database through the same local
 * client (tests and one-off scripts only).
 * The URL and token are never logged.
 *
 * Entry split: the remote branch uses `createClient` from
 * `@libsql/client/http`, which is pure JS over HTTP (no native package).
 * The `file:` and embedded-replica branches load the main
 * `@libsql/client` entry lazily (`createLocalClient` below): that node
 * entry statically pulls sqlite3 -> native `libsql`, so a static import
 * would crash the Vercel function at cold start when the native package
 * is absent from the bundle. Local scripts/tests run under tsx with
 * `node_modules` present, so the lazy branches resolve normally there.
 */

export const resolveDbPath = (): string => {
  const configured =
    process.env.SQLITE_PATH?.trim() || './data/preworkout.sqlite';

  return isAbsolute(configured) ? configured : resolve(projectRoot, configured);
};

/**
 * libsql `sync()` talks to the Turso primary (Poland → regional RTT is often
 * 150–300 ms). Calling it on every HTTP request made the single-threaded API
 * feel laggy, so a request only needs a sync when the last pull is older than
 * this window. Set DATABASE_SYNC_MIN_MS=0 to sync on every request.
 */
const syncMinIntervalMs = (): number => {
  const raw = process.env.DATABASE_SYNC_MIN_MS?.trim();
  if (raw === undefined || raw === '') {
    // Opt-in replicas only. 30 s is enough to see writes from another
    // instance without pulling pages on every request.
    return 30_000;
  }
  const n = Number(raw);

  return Number.isFinite(n) && n >= 0 ? n : 30_000;
};

/** Off by default: a serverless or one-shot replica is a full database download, counted as sync usage. */
const wantsEmbeddedReplica = (): boolean =>
  process.env.DATABASE_EMBEDDED_REPLICA?.trim() === '1';

/**
 * Replica-mode sync helpers on the async client. `syncNow`/`syncIfStale`
 * keep the old fire-and-forget shape (`() => void`): callers in request
 * handlers cannot block on the pull, and failures are logged here instead
 * of surfacing as synchronous throws.
 */
const makeReplicaSync = (
  client: Client,
): {
  syncNow: () => void;
  syncIfStale: () => void;
  syncInitial: () => Promise<void>;
} => {
  let last = 0;
  const syncNow = (): void => {
    last = Date.now();
    client.sync().catch((error: unknown) => {
      console.error('libsql replica sync failed', error);
    });
  };
  const syncIfStale = (): void => {
    if (Date.now() - last < syncMinIntervalMs()) {
      return;
    }
    syncNow();
  };
  const syncInitial = async (): Promise<void> => {
    await client.sync();
    last = Date.now();
  };

  return { syncNow, syncIfStale, syncInitial };
};

/**
 * Local-only client factory for the `file:` and embedded-replica branches.
 * The main `@libsql/client` entry is imported lazily so loading this module
 * never pulls sqlite3 -> native `libsql`; the Vercel function (remote
 * branch only) therefore cold-starts without the native package.
 */
const createLocalClient = async (config: Config): Promise<Client> => {
  const { createClient } = await import('@libsql/client');

  return createClient(config);
};

export interface IOpenedDatabase {
  /** Direct async libsql client (`@libsql/client`). */
  client: Client;
  /** Local file, or the replica file for an embedded replica (never the URL). */
  path: string;
  applied: string[];
  /** True only on the first boot that applied the db/seeds exercise library. */
  seededLibrary: boolean;
  /** Pull newest Turso writes if the last pull is older than DATABASE_SYNC_MIN_MS (default 30 s, replica mode only). */
  sync: () => void;
  /** Pull newest Turso writes now (e.g. a session another instance just created). */
  syncNow: () => void;
}

const openLibsql = async (url: string): Promise<IOpenedDatabase> => {
  if (url === ':memory:') {
    const client = await createLocalClient({ url: ':memory:' });
    await client.execute('PRAGMA foreign_keys = ON');

    const { applied, seededLibrary } = await migrateAndSeed(client);

    return {
      client,
      path: ':memory:',
      applied,
      seededLibrary,
      sync: () => {},
      syncNow: () => {},
    };
  }

  if (url.startsWith('file:')) {
    const file = url.slice('file:'.length);
    const path = isAbsolute(file) ? file : resolve(projectRoot, file);
    mkdirSync(dirname(path), { recursive: true });
    const client = await createLocalClient({
      url: pathToFileURL(path).href,
    });
    await client.execute('PRAGMA foreign_keys = ON');

    const { applied, seededLibrary } = await migrateAndSeed(client);

    return {
      client,
      path,
      applied,
      seededLibrary,
      sync: () => {},
      syncNow: () => {},
    };
  }

  const authToken = process.env.DATABASE_TOKEN?.trim() ?? '';

  if (!wantsEmbeddedReplica()) {
    // Direct primary: reads and writes go to Turso over HTTP, no sync bytes.
    // The http entry accepts `libsql://` verbatim (its config expansion
    // maps it to https; http with ?tls=0 maps to http) alongside plain
    // `https://`/`http://`, so no URL normalization is needed here.
    const client = createHttpClient({ url, authToken });
    const { applied, seededLibrary } = await retryIfTransient(() =>
      migrateAndSeed(client),
    );

    return {
      client,
      path: 'remote DATABASE_URL',
      applied,
      seededLibrary,
      sync: () => {},
      syncNow: () => {},
    };
  }

  const replica =
    process.env.DATABASE_REPLICA_PATH?.trim() ||
    resolve(projectRoot, 'data', 'preworkout-replica.db');
  mkdirSync(dirname(replica), { recursive: true });
  const client = await createLocalClient({
    url: pathToFileURL(replica).href,
    syncUrl: url,
    authToken,
  });
  const { syncNow, syncIfStale, syncInitial } = makeReplicaSync(client);
  await syncInitial();
  await client.execute('PRAGMA foreign_keys = ON');
  const { applied, seededLibrary } = await retryIfTransient(() =>
    migrateAndSeed(client),
  );

  return {
    client,
    path: `${replica} (embedded replica of DATABASE_URL)`,
    applied,
    seededLibrary,
    sync: syncIfStale,
    syncNow,
  };
};

export const openDatabase = async (): Promise<IOpenedDatabase> => {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    throw new Error(
      'DATABASE_URL is required (Turso). Set DATABASE_URL and DATABASE_TOKEN in .env.',
    );
  }

  return await openLibsql(url);
};
