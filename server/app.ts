/**
 * The Hono app (all `/api` routes), shared by the local server (`server/index.ts`)
 * and the Vercel function (`server/vercel.ts`).
 */
import type { DB } from './db.ts';
import type { Client } from '@libsql/client';

import { Hono } from 'hono';

import { createAiRoutes, createSystemRoutes } from './ai/mountAiRoutes.ts';
import { createAuth } from './auth.ts';
import { aiEnabled, blockAiWhenDisabled } from './features.ts';
import { createMcpRoutes } from './mcp.ts';
import {
  createOAuthPublicRoutes,
  createOAuthSessionRoutes,
  createWellKnownRoutes,
} from './oauth.ts';
import { createDataRoutes } from './routes/data.ts';
import { createExerciseRoutes } from './routes/training.ts';
import {
  isDbDriverError,
  isTransientDbError,
  TRANSIENT_DB_MESSAGE,
} from './sqliteErrors.ts';

export interface ICreateAppOptions {
  /** Runs before every request (e.g. pull the newest Turso writes). */
  beforeRequest?: () => void;
  /** Pull the newest Turso writes now (sessions / profiles from another instance). */
  syncNow?: () => void;
}

export const createApp = (
  db: DB,
  client: Client,
  options: ICreateAppOptions = {},
) => {
  const root = new Hono();
  // Path versioning: /api/v1 is an alias of the legacy /api mount below.
  // Internal middleware (auth, the AI gate, beforeRequest) matches on
  // legacy /api paths, so normalize the version segment away before the
  // shared sub-app runs; routing has already matched the /api/v1 mount
  // by the time this middleware executes.
  root.use('*', async (c, next) => {
    if (c.req.path.startsWith('/api/v1/')) {
      c.req.path = `/api${c.req.path.slice('/api/v1'.length)}`;
    } else if (c.req.path === '/api/v1') {
      c.req.path = '/api';
    }

    await next();
  });
  // OAuth discovery for MCP clients lives outside /api (RFC 8414 / RFC 9728).
  root.route('/.well-known', createWellKnownRoutes());
  // Unversioned liveness probe at the root; the /api/health route inside
  // the shared sub-app stays untouched.
  root.get('/health', (c) => c.json({ ok: true, ai: aiEnabled() }));

  const app = new Hono();

  // Remote MCP and the public OAuth endpoints have their own auth, so they are
  // mounted before the session auth.
  app.route('/', createMcpRoutes(db, client));
  app.route('/', createOAuthPublicRoutes(db));

  const auth = createAuth(db, client, { syncNow: options.syncNow });
  app.use('*', auth.middleware);
  app.use('*', blockAiWhenDisabled);
  if (options.beforeRequest) {
    const { beforeRequest } = options;
    app.use('*', async (c, next) => {
      const path = c.req.path;
      // Health / login should not wait on a Turso pull.
      if (path !== '/api/health' && !path.startsWith('/api/auth/')) {
        try {
          beforeRequest();
        } catch (err) {
          // Serve possibly stale data rather than failing the request.
          console.error('beforeRequest failed', err);
        }
      }
      await next();
    });
  }

  app.get('/health', (c) => c.json({ ok: true, ai: aiEnabled() }));
  auth.registerRoutes(app);
  if (aiEnabled()) {
    app.route('/', createAiRoutes());
    app.route('/', createSystemRoutes(db, client));
  }
  app.route('/', createDataRoutes(db, client, { syncNow: options.syncNow }));
  app.route('/', createExerciseRoutes(db));
  app.route('/', createOAuthSessionRoutes(db));

  app.onError((err, c) => {
    console.error(err);
    if (isTransientDbError(err)) {
      c.header('Retry-After', '1');

      return c.json({ error: TRANSIENT_DB_MESSAGE }, 503);
    }
    if (isDbDriverError(err)) {
      return c.json({ error: 'Internal server error' }, 500);
    }

    return c.json({ error: 'Internal server error' }, 500);
  });

  // The same sub-app (MCP/OAuth public routes, session auth, AI gate,
  // beforeRequest and onError included) is reachable under both the
  // legacy prefix and the versioned one.
  root.route('/api', app);
  root.route('/api/v1', app);

  return root;
};
