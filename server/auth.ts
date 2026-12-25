/**
 * Accounts and sessions.
 *
 * Sign-in is Sign in with Apple only (web: redirect flow below; iOS:
 * POST /auth/apple/native). Missing APPLE_* env only hides that method.
 *
 * Every session is an opaque token (`s1.…`, stored hashed in `sessions`), sent
 * as the httpOnly `pw_session` cookie (web) or as `Authorization: Bearer` (iOS).
 *
 * Local dev (no Apple config, not on Vercel): no login, every request is
 * `owner-user` - but only from a loopback socket, or when the explicit
 * `PREWORKOUT_LAN=1` opt-in is set on this process (see `ownerBypass` below).
 * Any other non-Vercel request without Apple config gets no bypass and must
 * present a valid session token like production.
 *
 *   GET    /api/auth/session        { required, authenticated, user, methods }
 *   GET    /api/auth/bootstrap      session + people + preferences + settings
 *   POST   /api/auth/logout         -> 204, session deleted, cookie cleared
 *   GET    /api/auth/apple/start    ?mode=signin|link -> redirect to Apple
 *   POST   /api/auth/apple/callback (Apple form_post) -> 303 to the app
 *   POST   /api/auth/apple/native   { identityToken, authorizationCode?, nonce?, fullName?, link? }
 *                                   -> { token, expiresAt, user }
 *   DELETE /api/auth/account        { confirm: true, authorizationCode? } -> 204
 */
import type { IUserRow } from './users.ts';
import type { Client } from '@libsql/client';
import type { Context, Hono, MiddlewareHandler } from 'hono';

import { getConnInfo } from '@hono/node-server/conninfo';
import {
  deleteCookie,
  getCookie,
  getSignedCookie,
  setCookie,
  setSignedCookie,
} from 'hono/cookie';
import { createHash, randomBytes } from 'node:crypto';

import {
  appleConfig,
  appleKeyConfigured,
  appleNativeEnabled,
  appleWebEnabled,
  decryptSecret,
  encryptSecret,
  exchangeAppleCode,
  revokeAppleToken,
  verifyAppleIdToken,
} from './apple.ts';
import {
  ensureOwnerPerson,
  getPreferences,
  getSettings,
  listPeople,
} from './repository.ts';
import {
  createAppleUser,
  createSession,
  deleteSession,
  deleteUserData,
  findUserByAppleSub,
  getUser,
  linkAppleSub,
  OWNER_USER_ID,
  saveAppleRefreshToken,
  SESSION_MAX_AGE_S,
  sessionUser,
  toAccount,
  TOKEN_PREFIX,
} from './users.ts';

declare module 'hono' {
  interface ContextVariableMap {
    /** Signed-in account (`owner-user` in local dev). */
    userId: string;
  }
}

const COOKIE = 'pw_session';
const STATE_COOKIE = 'pw_apple_state';
const STATE_PATH = '/api/auth/apple';

const sha256hex = (value: string): string =>
  createHash('sha256').update(value).digest('hex');

/** Signs the Apple state cookie and encrypts stored Apple refresh tokens. */
const authSecret = (): string => process.env.SESSION_SECRET?.trim() || '';

/**
 * Rejects obviously weak/short SESSION_SECRET values at startup (an unset
 * secret stays allowed: local dev without Apple config needs none). Stored
 * Apple refresh tokens are encrypted with HKDF-SHA256-derived keys (v2
 * envelope in `apple.ts`, with dual-read of legacy `g1.` ciphertexts).
 */
const assertStrongSessionSecret = (): void => {
  const secret = authSecret();
  if (!secret) {
    return;
  }
  if (secret.length < 32 || new Set(secret).size < 8) {
    throw new Error(
      'SESSION_SECRET is too weak: set a random secret of at least 32 characters (e.g. `openssl rand -hex 32`).',
    );
  }
};

const webAppleAvailable = (): boolean => appleWebEnabled() && !!authSecret();

/** Login required: on Vercel, or whenever Sign in with Apple is configured. */
const authRequired = (): boolean =>
  appleWebEnabled() || appleNativeEnabled() || !!process.env.VERCEL;

/** Explicit LAN opt-in, shared with the Vite dev server (`vite.config.ts`). */
const lanEnabled = (): boolean => process.env.PREWORKOUT_LAN === '1';

/**
 * True when the request arrived on a loopback socket. Uses the actual socket
 * address (`getConnInfo`), never headers: `X-Forwarded-For` is spoofable on a
 * direct connection. Requests proxied by Vite also arrive from loopback, so
 * LAN reachability is controlled by the Vite binding (127.0.0.1 by default),
 * not by this check alone. Unknown/missing connection info (non-Node
 * runtimes, in-process calls) is not loopback: fail closed.
 */
const isLoopbackRequest = (c: Context): boolean => {
  try {
    const address = getConnInfo(c).remote.address?.toLowerCase() ?? '';
    const normalized = address.startsWith('::ffff:')
      ? address.slice('::ffff:'.length)
      : address;

    return normalized === '::1' || normalized.startsWith('127.');
  } catch {
    return false;
  }
};

/**
 * Local-dev owner bypass: outside Vercel and without Apple config every
 * request would otherwise be auto-owned. Restricted to loopback requests, or
 * to processes started with the explicit `PREWORKOUT_LAN=1` opt-in (`dev:all`
 * passes the shell env to both processes; with separate terminals set it in
 * both). Production/Vercel is unaffected: there `authRequired()` is true, so
 * the bypass never applies.
 */
const ownerBypass = (c: Context): boolean =>
  !authRequired() && (lanEnabled() || isLoopbackRequest(c));

/** Same-origin path to return to after sign-in (e.g. the OAuth consent screen). */
const safeReturnPath = (value: string | undefined): string | null =>
  value &&
  value.length <= 2000 &&
  value.startsWith('/') &&
  !value.startsWith('//') &&
  !value.includes('\\')
    ? value
    : null;

const isHttps = (c: Context): boolean =>
  new URL(c.req.url).protocol === 'https:';

const setSessionCookie = (c: Context, token: string) => {
  setCookie(c, COOKIE, token, {
    httpOnly: true,
    maxAge: SESSION_MAX_AGE_S,
    path: '/',
    sameSite: 'Lax',
    secure: isHttps(c),
  });
};

const bearerToken = (c: Context): string | null => {
  const header = c.req.header('Authorization') ?? '';
  const match = /^Bearer\s+(\S+)$/i.exec(header);

  return match ? match[1] : null;
};

export interface IAuthOptions {
  /** Pull the newest Turso writes now (a session created on another instance). */
  syncNow?: () => void;
}

export const createAuth = (client: Client, options: IAuthOptions = {}) => {
  assertStrongSessionSecret();
  let lastForcedSync = 0;
  const forceSync = (): boolean => {
    if (!options.syncNow || Date.now() - lastForcedSync < 1000) {
      return false;
    }
    lastForcedSync = Date.now();
    try {
      options.syncNow();

      return true;
    } catch (err) {
      console.error('auth sync failed', err);

      return false;
    }
  };

  const lookup = async (token: string): Promise<string | null> => {
    const row = await sessionUser(client, token);
    // Only Apple sessions are accepted; old password sessions stay rejected.
    if (!row || row.method !== 'apple') {
      return null;
    }

    return row.userId;
  };

  /** Token of the request: bearer header first, then the cookie (new tokens only). */
  const requestToken = (c: Context): string | null => {
    const bearer = bearerToken(c);
    if (bearer) {
      return bearer;
    }
    const cookie = getCookie(c, COOKIE);

    return cookie?.startsWith(TOKEN_PREFIX) ? cookie : null;
  };

  /** Signed-in user id, or null. */
  const resolveUser = async (c: Context): Promise<string | null> => {
    // No bypass (non-loopback, no LAN opt-in): fall through to the token check.
    if (ownerBypass(c)) {
      return OWNER_USER_ID;
    }
    const token = requestToken(c);
    if (token) {
      const userId = await lookup(token);
      if (userId) {
        return userId;
      }
      // Another instance may have just created it (replica up to ~2 s behind).
      if (forceSync()) {
        return await lookup(token);
      }

      return null;
    }

    return null;
  };

  const middleware: MiddlewareHandler = async (c, next) => {
    const path = c.req.path;
    if (path === '/api/health' || path.startsWith('/api/auth/')) {
      return next();
    }
    const userId = await resolveUser(c);
    if (!userId) {
      return c.json({ error: 'Unauthorized' }, 401);
    }
    c.set('userId', userId);

    return next();
  };

  const startSession = async (c: Context, userId: string): Promise<void> => {
    const old = requestToken(c);
    if (old) {
      await deleteSession(client, old);
    }
    const { token } = await createSession(client, userId, 'cookie');
    setSessionCookie(c, token);
  };

  const storeRefreshToken = async (
    userId: string,
    code: string | undefined,
    clientId: string,
    redirectUri?: string,
  ) => {
    if (!code || !appleKeyConfigured() || !authSecret()) {
      return;
    }
    try {
      const refresh = await exchangeAppleCode(code, clientId, redirectUri);
      if (refresh) {
        await saveAppleRefreshToken(
          client,
          userId,
          encryptSecret(refresh, authSecret()),
          clientId,
        );
      }
    } catch (err) {
      // Only needed to revoke on account deletion; sign-in still succeeds.
      console.error('Apple code exchange failed', err);
    }
  };

  /**
   * Revokes the account's Apple tokens before deletion: one from a fresh
   * authorization code (native app) and the one stored at sign-in. Deletion
   * goes on when this fails, so every failure is logged (no token values).
   */
  const revokeAppleAccess = async (
    user: IUserRow,
    authorizationCode: string,
  ): Promise<void> => {
    const fail = (reason: string, err?: unknown) =>
      console.error(
        `Apple token revocation failed for account ${user.id}: ${reason}`,
        ...(err === undefined ? [] : [err]),
      );
    if (!appleKeyConfigured()) {
      fail('Sign in with Apple key is not configured');

      return;
    }
    const tokens: { refresh: string; clientId: string }[] = [];
    const bundleId = appleConfig().bundleId;
    if (authorizationCode && bundleId) {
      try {
        const refresh = await exchangeAppleCode(authorizationCode, bundleId);
        if (refresh) {
          tokens.push({ refresh, clientId: bundleId });
        } else {
          fail('no refresh token for the authorization code');
        }
      } catch (err) {
        fail('authorization code exchange', err);
      }
    }
    if (user.apple_refresh_token) {
      const refresh = authSecret()
        ? decryptSecret(user.apple_refresh_token, authSecret())
        : null;
      if (refresh && user.apple_client_id) {
        tokens.push({ refresh, clientId: user.apple_client_id });
      } else {
        fail('stored refresh token is unreadable');
      }
    }
    if (tokens.length === 0) {
      fail('no token to revoke');
    }
    for (const { refresh, clientId } of tokens) {
      try {
        await revokeAppleToken(refresh, clientId);
      } catch (err) {
        fail('revoke request', err);
      }
    }
  };

  const registerRoutes = (app: Hono) => {
    const sessionPayload = async (userId: string | null) => {
      const user = userId ? await getUser(client, userId) : null;

      return {
        required: authRequired(),
        authenticated: !!user,
        user: user ? toAccount(user) : null,
        methods: {
          apple: webAppleAvailable(),
          password: false,
        },
      };
    };

    const loadPeople = async (userId: string) => {
      let people = await listPeople(client, userId);
      if (people.length === 0) {
        try {
          options.syncNow?.();
        } catch (err) {
          console.error('people sync failed', err);
        }
        people = await listPeople(client, userId);
      }
      const user = await getUser(client, userId);
      if (people.length === 0 && user) {
        await ensureOwnerPerson(client, userId, user.name ?? '');
        people = await listPeople(client, userId);
      }

      return people;
    };

    app.get('/auth/session', async (c) => {
      const userId = await resolveUser(c);

      return c.json(await sessionPayload(userId));
    });

    /** One round-trip for the data the web app needs before it can render. */
    app.get('/auth/bootstrap', async (c) => {
      const userId = await resolveUser(c);
      const session = await sessionPayload(userId);
      if (!session.authenticated || !userId) {
        return c.json({
          session,
          people: [],
          preferences: null,
          settings: null,
          personId: null,
        });
      }

      const people = await loadPeople(userId);
      const requested = c.req.query('personId');
      const personId =
        (requested && people.some((person) => person.id === requested)
          ? requested
          : null) ??
        people.find((person) => person.isOwner)?.id ??
        people[0]?.id ??
        null;
      const settings = personId ? await getSettings(client, personId) : null;
      const preferences = await getPreferences(client, userId);

      return c.json({ session, people, preferences, settings, personId });
    });

    app.post('/auth/logout', async (c) => {
      const token = requestToken(c);
      if (token) {
        await deleteSession(client, token);
      }
      deleteCookie(c, COOKIE, { path: '/' });

      return c.body(null, 204);
    });

    // Web Sign in with Apple

    const redirectUri = (c: Context): string => {
      const url = new URL(c.req.url);
      const local = /^(localhost|127\.|\[::1\])/.test(url.hostname);

      return `${local ? url.protocol : 'https:'}//${url.host}/api/auth/apple/callback`;
    };

    app.get('/auth/apple/start', async (c) => {
      const mode = c.req.query('mode') === 'link' ? 'link' : 'signin';
      const back = mode === 'link' ? '/settings/account' : '/';
      if (!webAppleAvailable()) {
        return c.redirect(`${back}?auth_error=apple_unavailable`, 303);
      }
      let userId: string | null = null;
      if (mode === 'link') {
        userId = await resolveUser(c);
        if (!userId) {
          return c.redirect('/?auth_error=not_signed_in', 303);
        }
      }
      const returnTo =
        mode === 'signin' ? safeReturnPath(c.req.query('return')) : null;
      const state = randomBytes(16).toString('base64url');
      const nonce = randomBytes(16).toString('base64url');
      await setSignedCookie(
        c,
        STATE_COOKIE,
        Buffer.from(
          JSON.stringify({ state, nonce, mode, userId, returnTo }),
        ).toString('base64url'),
        authSecret(),
        {
          httpOnly: true,
          maxAge: 600,
          path: STATE_PATH,
          // Apple posts the result cross-site (form_post).
          sameSite: 'None',
          secure: true,
        },
      );
      const params = new URLSearchParams({
        client_id: appleConfig().servicesId,
        redirect_uri: redirectUri(c),
        response_type: 'code id_token',
        response_mode: 'form_post',
        scope: 'name email',
        state,
        nonce,
      });

      return c.redirect(
        `https://appleid.apple.com/auth/authorize?${params.toString()}`,
        302,
      );
    });

    app.post('/auth/apple/callback', async (c) => {
      const raw = authSecret()
        ? await getSignedCookie(c, authSecret(), STATE_COOKIE)
        : false;
      deleteCookie(c, STATE_COOKIE, {
        path: STATE_PATH,
        secure: true,
        sameSite: 'None',
      });
      let saved: {
        state: string;
        nonce: string;
        mode: 'signin' | 'link';
        userId: string | null;
        returnTo?: string | null;
      } | null = null;
      try {
        saved = raw
          ? JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'))
          : null;
      } catch {
        saved = null;
      }
      const back = saved?.mode === 'link' ? '/settings/account' : '/';
      const fail = (code: string) =>
        c.redirect(`${back}?auth_error=${code}`, 303);

      const form = await c.req.parseBody();
      const field = (name: string): string | undefined =>
        typeof form[name] === 'string' ? (form[name] as string) : undefined;

      if (field('error')) {
        return fail(
          field('error') === 'user_cancelled_authorize'
            ? 'apple_cancelled'
            : 'apple_failed',
        );
      }
      if (!saved || !webAppleAvailable() || field('state') !== saved.state) {
        return fail('apple_state');
      }
      const idToken = field('id_token');
      if (!idToken) {
        return fail('apple_failed');
      }
      try {
        const servicesId = appleConfig().servicesId;
        const identity = await verifyAppleIdToken(
          idToken,
          [servicesId],
          saved.nonce,
        );
        const owner = await findUserByAppleSub(client, identity.sub);

        let userId: string;
        if (saved.mode === 'link') {
          if (!saved.userId || !(await getUser(client, saved.userId))) {
            return fail('not_signed_in');
          }
          if (owner && owner.id !== saved.userId) {
            return fail('apple_in_use');
          }
          await linkAppleSub(client, saved.userId, identity);
          userId = saved.userId;
        } else if (owner) {
          userId = owner.id;
        } else {
          // Apple sends the name only on the very first authorization.
          let name = '';
          try {
            const user = JSON.parse(field('user') ?? '{}') as {
              name?: { firstName?: string; lastName?: string };
            };
            name = [user.name?.firstName, user.name?.lastName]
              .filter(Boolean)
              .join(' ');
          } catch {
            name = '';
          }
          userId = (await createAppleUser(client, { ...identity, name })).id;
        }
        await storeRefreshToken(
          userId,
          field('code'),
          servicesId,
          redirectUri(c),
        );
        await startSession(c, userId);

        return c.redirect(
          saved.mode === 'link'
            ? '/settings/account?linked=1'
            : (safeReturnPath(saved.returnTo ?? undefined) ?? '/'),
          303,
        );
      } catch (err) {
        console.error('Apple sign-in failed', err);

        return fail('apple_failed');
      }
    });

    // Native Sign in with Apple (iOS)

    app.post('/auth/apple/native', async (c) => {
      if (!appleNativeEnabled()) {
        return c.json({ error: 'Sign in with Apple is not configured' }, 503);
      }
      const body = (await c.req.json().catch(() => null)) as {
        identityToken?: unknown;
        authorizationCode?: unknown;
        nonce?: unknown;
        fullName?: unknown;
        link?: unknown;
      } | null;
      const identityToken =
        typeof body?.identityToken === 'string' ? body.identityToken : '';
      if (!identityToken) {
        return c.json({ error: 'identityToken required' }, 400);
      }
      const bundleId = appleConfig().bundleId;
      // Backward compatible: clients that do not send a nonce yet keep signing
      // in (no nonce expected); a present nonce must match the token exactly.
      // The iOS client still needs to generate a random nonce per sign-in,
      // pass its sha256 hex as ASAuthorizationAppleIDRequest.nonce, and send
      // the raw value here.
      const rawNonce = typeof body?.nonce === 'string' ? body.nonce.trim() : '';
      let identity;
      try {
        identity = await verifyAppleIdToken(
          identityToken,
          [bundleId],
          rawNonce ? sha256hex(rawNonce) : undefined,
        );
      } catch (err) {
        console.error('Apple native sign-in failed', err);

        return c.json({ error: 'Invalid Apple identity token' }, 401);
      }
      const owner = await findUserByAppleSub(client, identity.sub);
      let userId: string;
      if (body?.link === true) {
        const current = await resolveUser(c);
        if (!current) {
          return c.json({ error: 'Unauthorized' }, 401);
        }
        if (owner && owner.id !== current) {
          return c.json({ error: 'apple_in_use' }, 409);
        }
        await linkAppleSub(client, current, identity);
        userId = current;
      } else if (owner) {
        userId = owner.id;
      } else {
        const name =
          typeof body?.fullName === 'string' ? body.fullName.trim() : '';
        userId = (await createAppleUser(client, { ...identity, name })).id;
      }
      await storeRefreshToken(
        userId,
        typeof body?.authorizationCode === 'string'
          ? body.authorizationCode
          : undefined,
        bundleId,
      );
      const session = await createSession(client, userId, 'bearer');

      return c.json({
        token: session.token,
        expiresAt: session.expiresAt,
        user: toAccount((await getUser(client, userId))!),
      });
    });

    // Account deletion (App Store requirement)

    app.delete('/auth/account', async (c) => {
      const userId = await resolveUser(c);
      const user = userId ? await getUser(client, userId) : null;
      if (!user) {
        return c.json({ error: 'Unauthorized' }, 401);
      }
      if (user.is_admin === 1) {
        return c.json({ error: 'The owner account cannot be deleted' }, 403);
      }
      const body = (await c.req.json().catch(() => null)) as {
        confirm?: unknown;
        authorizationCode?: unknown;
      } | null;
      if (body?.confirm !== true) {
        return c.json({ error: 'confirm: true required' }, 400);
      }
      if (user.apple_sub) {
        await revokeAppleAccess(
          user,
          typeof body.authorizationCode === 'string'
            ? body.authorizationCode
            : '',
        );
      }
      await deleteUserData(client, user.id);
      deleteCookie(c, COOKIE, { path: '/' });

      return c.body(null, 204);
    });
  };

  return { middleware, registerRoutes };
};
