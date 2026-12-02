/**
 * The Hono app (all `/api` routes), shared by the local server (`server/index.ts`)
 * and the Vercel function (`server/vercel.ts`).
 */
import type { DB } from './db.ts';

import { Hono } from 'hono';

import { createAuth } from './auth.ts';
import { aiEnabled, blockAiWhenDisabled } from './features.ts';
import { createMcpRoutes } from './mcp.ts';
import {
  createOAuthPublicRoutes,
  createOAuthSessionRoutes,
  createWellKnownRoutes,
} from './oauth.ts';
import { createAiRoutes } from './routes/ai.ts';
import { createDataRoutes } from './routes/data.ts';
import { createSystemRoutes } from './routes/system.ts';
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

export const createApp = (db: DB, options: ICreateAppOptions = {}) => {
  const root = new Hono();
  // OAuth discovery for MCP clients lives outside /api (RFC 8414 / RFC 9728).
  root.route('/.well-known', createWellKnownRoutes());

  const app = new Hono().basePath('/api');

  // Remote MCP and the public OAuth endpoints have their own auth, so they are
  // mounted before the session auth.
  app.route('/', createMcpRoutes(db));
  app.route('/', createOAuthPublicRoutes(db));

  const auth = createAuth(db, { syncNow: options.syncNow });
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
    app.route('/', createSystemRoutes(db));
  }
  app.route('/', createDataRoutes(db, { syncNow: options.syncNow }));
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

    return c.json({ error: err.message || 'Internal server error' }, 500);
  });

  root.route('/', app);

  return root;
};
