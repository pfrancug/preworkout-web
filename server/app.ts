/**
 * The Hono app (all `/api` routes), shared by the local server (`server/index.ts`)
 * and the Vercel function (`server/vercel.ts`).
 */
import type { DB } from './db.ts';

import { Hono } from 'hono';

import { registerAuthRoutes, requireSession } from './auth.ts';
import { aiEnabled, blockAiWhenDisabled } from './features.ts';
import { createAiRoutes } from './routes/ai.ts';
import { createDataRoutes } from './routes/data.ts';
import { createSystemRoutes } from './routes/system.ts';
import { createExerciseRoutes } from './routes/training.ts';

export interface ICreateAppOptions {
  /** Runs before every request (e.g. pull the newest Turso writes). */
  beforeRequest?: () => void;
}

export const createApp = (db: DB, options: ICreateAppOptions = {}) => {
  const app = new Hono().basePath('/api');

  app.use('*', requireSession);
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
  registerAuthRoutes(app);
  if (aiEnabled()) {
    app.route('/', createAiRoutes());
    app.route('/', createSystemRoutes(db));
  }
  app.route('/', createDataRoutes(db));
  app.route('/', createExerciseRoutes(db));

  app.onError((err, c) => {
    console.error(err);

    return c.json({ error: err.message || 'Internal server error' }, 500);
  });

  return app;
};
