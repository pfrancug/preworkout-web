/**
 * Optional single shared password for a deployed instance (`APP_PASSWORD`).
 * Unset (local dev) = no protection. Set = every `/api/*` call except
 * `/api/health` and `/api/auth/*` needs a signed httpOnly session cookie,
 * obtained with POST /api/auth/login { password }.
 *
 *   GET  /api/auth/session   { required, authenticated }
 *   POST /api/auth/login     { password } -> 204 + cookie | 401
 *   POST /api/auth/logout    -> 204, cookie cleared
 */
import type { Hono, MiddlewareHandler } from 'hono';

import { deleteCookie, getSignedCookie, setSignedCookie } from 'hono/cookie';
import { createHash, timingSafeEqual } from 'node:crypto';

const COOKIE = 'pw_session';
const MAX_AGE_S = 60 * 60 * 24 * 180;

const password = (): string => process.env.APP_PASSWORD ?? '';

/** Signing secret: `SESSION_SECRET`, or derived from the password (changing it logs everyone out). */
const secret = (): string =>
  process.env.SESSION_SECRET?.trim() ||
  createHash('sha256').update(`preworkout-session:${password()}`).digest('hex');

const sameText = (a: string, b: string): boolean => {
  const x = createHash('sha256').update(a).digest();
  const y = createHash('sha256').update(b).digest();

  return timingSafeEqual(x, y);
};

const isAuthenticated = async (
  c: Parameters<MiddlewareHandler>[0],
): Promise<boolean> => {
  const value = await getSignedCookie(c, secret(), COOKIE);
  if (!value) {
    return false;
  }
  const issued = Number(value.split('.')[1]);

  return Number.isFinite(issued) && Date.now() - issued < MAX_AGE_S * 1000;
};

export const authEnabled = (): boolean => password().length > 0;

export const registerAuthRoutes = (app: Hono) => {
  app.get('/auth/session', async (c) =>
    c.json({
      required: authEnabled(),
      authenticated: !authEnabled() || (await isAuthenticated(c)),
    }),
  );

  app.post('/auth/login', async (c) => {
    if (!authEnabled()) {
      return c.body(null, 204);
    }
    const body = (await c.req.json().catch(() => null)) as {
      password?: unknown;
    } | null;
    const given = typeof body?.password === 'string' ? body.password : '';
    if (!sameText(given, password())) {
      // Slow down guessing a little.
      await new Promise((r) => setTimeout(r, 600));

      return c.json({ error: 'Invalid password' }, 401);
    }
    await setSignedCookie(c, COOKIE, `v1.${Date.now()}`, secret(), {
      httpOnly: true,
      maxAge: MAX_AGE_S,
      path: '/',
      sameSite: 'Lax',
      secure: new URL(c.req.url).protocol === 'https:',
    });

    return c.body(null, 204);
  });

  app.post('/auth/logout', (c) => {
    deleteCookie(c, COOKIE, { path: '/' });

    return c.body(null, 204);
  });
};

/** Blocks `/api/*` without a valid session when `APP_PASSWORD` is set. */
export const requireSession: MiddlewareHandler = async (c, next) => {
  const path = c.req.path;
  if (
    !authEnabled() ||
    path === '/api/health' ||
    path.startsWith('/api/auth/')
  ) {
    return next();
  }
  if (!(await isAuthenticated(c))) {
    return c.json({ error: 'Unauthorized' }, 401);
  }

  return next();
};
