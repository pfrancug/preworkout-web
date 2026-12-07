/**
 * OAuth 2.1 authorization server for the remote MCP endpoint (`/api/mcp`):
 * every account connects its own AI client and the client reads only that
 * account's data (read-only scope `mcp:read`).
 *
 *   GET  /.well-known/oauth-protected-resource[/api/mcp]   RFC 9728
 *   GET  /.well-known/oauth-authorization-server           RFC 8414
 *   POST /api/oauth/register      Dynamic Client Registration (RFC 7591)
 *   GET  /api/oauth/authorize     validates, then -> /oauth/consent (web app, needs the session)
 *   GET  /api/oauth/authorize/info      (session) what the consent screen shows
 *   POST /api/oauth/authorize/decision  (session) { params, approve } -> { redirect }
 *   POST /api/oauth/token         authorization_code (+ PKCE S256, mandatory) | refresh_token (rotated)
 *   POST /api/oauth/revoke        RFC 7009
 *   GET  /api/oauth/connections         (session) connected apps of the account
 *   DELETE /api/oauth/connections/:id   (session) revoke one app
 *
 * Only SHA-256 hashes of client secrets, codes and tokens are stored.
 * Access tokens live 1 h, refresh tokens 60 days, codes 10 min (single use).
 */
import type { Executor } from './sql.ts';
import type { Client } from '@libsql/client';
import type { Context } from 'hono';

import { Hono } from 'hono';
import { cors } from 'hono/cors';
import {
  createHash,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';

import { createRateLimiter, rateLimitMiddleware } from './rate-limit.ts';
import { queryAll, queryOne, runSql, withWriteTx } from './sql.ts';

export const MCP_SCOPE = 'mcp:read';

const ACCESS_TTL_S = 60 * 60;
const REFRESH_TTL_S = 60 * 24 * 60 * 60;
const CODE_TTL_S = 10 * 60;
const STALE_CLIENT_DAYS = 30;
const MAX_REDIRECT_URIS = 10;
const AUTH_METHODS = [
  'none',
  'client_secret_post',
  'client_secret_basic',
] as const;
type AuthMethod = (typeof AUTH_METHODS)[number];
const BLOCKED_SCHEMES = new Set([
  'javascript:',
  'data:',
  'file:',
  'vbscript:',
  'blob:',
  'about:',
  'ftp:',
  'ws:',
  'wss:',
]);
const PKCE_RE = /^[A-Za-z0-9\-._~]{43,128}$/;

const sha = (value: string): string =>
  createHash('sha256').update(value).digest('hex');

const sameHash = (a: string, b: string): boolean => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);

  return x.length === y.length && timingSafeEqual(x, y);
};

const newSecret = (prefix: string): string =>
  `${prefix}${randomBytes(32).toString('base64url')}`;

const nowIso = (): string => new Date().toISOString();

const inSeconds = (seconds: number): string =>
  new Date(Date.now() + seconds * 1000).toISOString();

/** `https://<host>` of the request (http only for localhost). */
export const publicOrigin = (c: Context): string => {
  const url = new URL(c.req.url);
  const host =
    c.req.header('x-forwarded-host')?.split(',')[0].trim() || url.host;
  const local = /^(localhost|127\.|\[::1\])/.test(host);

  return `${local ? url.protocol : 'https:'}//${host}`;
};

export const mcpResource = (c: Context): string => `${publicOrigin(c)}/api/mcp`;

export const resourceMetadataUrl = (c: Context): string =>
  `${publicOrigin(c)}/.well-known/oauth-protected-resource/api/mcp`;

/** https, http on loopback only, or a native app's private-use scheme (RFC 8252). No fragments. */
export const validRedirectUri = (raw: string): boolean => {
  if (raw.length > 2000) {
    return false;
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.hash || raw.includes('#')) {
    return false;
  }
  if (url.protocol === 'https:') {
    return !!url.hostname;
  }
  if (url.protocol === 'http:') {
    return ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  }

  return (
    !BLOCKED_SCHEMES.has(url.protocol) &&
    /^[a-z][a-z0-9+.-]*:$/.test(url.protocol)
  );
};

/** What the consent screen shows as the destination (host, or the app scheme). */
const redirectLabel = (raw: string): string => {
  try {
    const url = new URL(raw);

    return url.host || url.protocol.replace(/:$/, '');
  } catch {
    return raw;
  }
};

// Storage

interface ClientRow {
  id: string;
  secret_hash: string | null;
  name: string;
  redirect_uris: string;
  auth_method: AuthMethod;
  created_at: string;
}

const getClient = async (
  exec: Executor,
  id: string,
): Promise<ClientRow | null> =>
  (await queryOne<ClientRow>(exec, 'SELECT * FROM oauth_clients WHERE id = ?', [
    id,
  ])) ?? null;

const clientRedirectUris = (client: ClientRow): string[] => {
  try {
    const value: unknown = JSON.parse(client.redirect_uris);

    return Array.isArray(value)
      ? value.filter((item): item is string => typeof item === 'string')
      : [];
  } catch {
    return [];
  }
};

interface IIssued {
  access_token: string;
  token_type: 'Bearer';
  expires_in: number;
  refresh_token: string;
  scope: string;
}

const issueGrant = async (
  exec: Executor,
  input: {
    clientId: string;
    userId: string;
    scope: string;
    resource: string | null;
  },
): Promise<IIssued> => {
  const access = newSecret('pwa_');
  const refresh = newSecret('pwr_');
  await runSql(
    exec,
    `INSERT INTO oauth_grants (id, client_id, user_id, scope, resource, access_hash,
       access_expires_at, refresh_hash, refresh_expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      randomUUID(),
      input.clientId,
      input.userId,
      input.scope,
      input.resource,
      sha(access),
      inSeconds(ACCESS_TTL_S),
      sha(refresh),
      inSeconds(REFRESH_TTL_S),
    ],
  );

  return {
    access_token: access,
    token_type: 'Bearer',
    expires_in: ACCESS_TTL_S,
    refresh_token: refresh,
    scope: input.scope,
  };
};

/** Account of a valid OAuth access token (touches last_used_at at most every 10 min). */
export const verifyAccessToken = async (
  exec: Executor,
  token: string,
): Promise<{ userId: string; clientId: string } | null> => {
  const row = await queryOne<{
    id: string;
    user_id: string;
    client_id: string;
    access_expires_at: string;
    last_used_at: string | null;
  }>(
    exec,
    `SELECT g.id, g.user_id, g.client_id, g.access_expires_at, g.last_used_at
       FROM oauth_grants g JOIN users u ON u.id = g.user_id WHERE g.access_hash = ?`,
    [sha(token)],
  );
  if (!row || row.access_expires_at < nowIso()) {
    return null;
  }
  if (
    !row.last_used_at ||
    Date.now() - Date.parse(row.last_used_at) > 10 * 60 * 1000
  ) {
    await runSql(
      exec,
      'UPDATE oauth_grants SET last_used_at = ? WHERE id = ?',
      [nowIso(), row.id],
    );
  }

  return { userId: row.user_id, clientId: row.client_id };
};

// Authorization request

interface IAuthorizeParams {
  clientId: string;
  clientName: string;
  redirectUri: string;
  state: string | null;
  codeChallenge: string;
  scope: string;
  resource: string | null;
}

type ParsedAuthorize =
  | { ok: true; params: IAuthorizeParams }
  /** Cannot redirect back (unknown client / redirect_uri): show the error here. */
  | { ok: false; fatal: true; description: string }
  | { ok: false; fatal: false; redirect: string; description: string };

const withQuery = (base: string, params: Record<string, string | null>) => {
  const url = new URL(base);
  for (const [key, value] of Object.entries(params)) {
    if (value !== null) {
      url.searchParams.set(key, value);
    }
  }

  return url.toString();
};

const normalizeResource = (value: string): string => value.replace(/\/+$/, '');

const parseAuthorize = async (
  exec: Executor,
  c: Context,
  get: (key: string) => string | undefined,
): Promise<ParsedAuthorize> => {
  const clientRow = await getClient(exec, get('client_id') ?? '');
  if (!clientRow) {
    return { ok: false, fatal: true, description: 'Unknown client_id' };
  }
  const uris = clientRedirectUris(clientRow);
  const redirectUri =
    get('redirect_uri') ?? (uris.length === 1 ? uris[0] : undefined);
  if (!redirectUri || !uris.includes(redirectUri)) {
    return {
      ok: false,
      fatal: true,
      description: 'redirect_uri does not match a registered redirect URI',
    };
  }
  const state = get('state') ?? null;
  const back = (error: string, description: string): ParsedAuthorize => ({
    ok: false,
    fatal: false,
    description,
    redirect: withQuery(redirectUri, {
      error,
      error_description: description,
      state,
      iss: publicOrigin(c),
    }),
  });
  if (get('response_type') !== 'code') {
    return back('unsupported_response_type', 'response_type must be code');
  }
  const challenge = get('code_challenge') ?? '';
  if (!PKCE_RE.test(challenge) || get('code_challenge_method') !== 'S256') {
    return back(
      'invalid_request',
      'PKCE with code_challenge_method=S256 is required',
    );
  }
  const resource = get('resource');
  if (
    resource &&
    normalizeResource(resource) !== mcpResource(c) &&
    normalizeResource(resource) !== publicOrigin(c)
  ) {
    return back('invalid_target', 'Unknown resource');
  }

  return {
    ok: true,
    params: {
      clientId: clientRow.id,
      clientName: clientRow.name,
      redirectUri,
      state,
      codeChallenge: challenge,
      // Only one scope exists; unknown requested scopes are not granted.
      scope: MCP_SCOPE,
      resource: resource ? normalizeResource(resource) : null,
    },
  };
};

const oauthError = (
  c: Context,
  error: string,
  description: string,
  status: 400 | 401 = 400,
) => {
  c.header('Cache-Control', 'no-store');

  return c.json({ error, error_description: description }, status);
};

const errorPage = (c: Context, description: string) =>
  c.html(
    `<!doctype html><meta charset="utf-8"><title>PreWorkout</title><body style="font-family:system-ui;padding:2rem"><h1>Authorization error</h1><p>${description.replace(/[<>&"]/g, '')}</p></body>`,
    400,
  );

/** Client of a token / revoke request (Basic header or body), checked against its auth method. */
const authenticateClient = async (
  exec: Executor,
  c: Context,
  form: Record<string, string>,
): Promise<ClientRow | null> => {
  let id = form.client_id ?? '';
  let secret = form.client_secret ?? '';
  const basic = /^Basic\s+(.+)$/i.exec(c.req.header('authorization') ?? '');
  if (basic) {
    const decoded = Buffer.from(basic[1], 'base64').toString('utf8');
    const colon = decoded.indexOf(':');
    if (colon > 0) {
      id = decodeURIComponent(decoded.slice(0, colon));
      secret = decodeURIComponent(decoded.slice(colon + 1));
    }
  }
  const clientRow = id ? await getClient(exec, id) : null;
  if (!clientRow) {
    return null;
  }
  if (clientRow.auth_method === 'none') {
    return clientRow;
  }

  return secret &&
    clientRow.secret_hash &&
    sameHash(sha(secret), clientRow.secret_hash)
    ? clientRow
    : null;
};

const readForm = async (c: Context): Promise<Record<string, string>> => {
  const type = c.req.header('content-type') ?? '';
  const raw: Record<string, unknown> = type.includes('application/json')
    ? ((await c.req.json().catch(() => ({}))) as Record<string, unknown>)
    : ((await c.req.parseBody().catch(() => ({}))) as Record<string, unknown>);
  const form: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw ?? {})) {
    if (typeof value === 'string') {
      form[key] = value;
    }
  }

  return form;
};

const s256 = (verifier: string): string =>
  createHash('sha256').update(verifier).digest('base64url');

// Routes

const metadataCors = cors({ origin: '*', allowMethods: ['GET', 'OPTIONS'] });

/** Mounted at `/.well-known` on the root app (outside `/api`). */
export const createWellKnownRoutes = () => {
  const routes = new Hono();
  routes.use('*', metadataCors);

  const protectedResource = (c: Context) =>
    c.json({
      resource: mcpResource(c),
      authorization_servers: [publicOrigin(c)],
      scopes_supported: [MCP_SCOPE],
      bearer_methods_supported: ['header'],
      resource_name: 'PreWorkout',
      resource_documentation: `${publicOrigin(c)}/settings/mcp`,
    });
  routes.get('/oauth-protected-resource', protectedResource);
  routes.get('/oauth-protected-resource/api/mcp', protectedResource);

  const authorizationServer = (c: Context) => {
    const origin = publicOrigin(c);

    return c.json({
      issuer: origin,
      authorization_endpoint: `${origin}/api/oauth/authorize`,
      token_endpoint: `${origin}/api/oauth/token`,
      registration_endpoint: `${origin}/api/oauth/register`,
      revocation_endpoint: `${origin}/api/oauth/revoke`,
      response_types_supported: ['code'],
      response_modes_supported: ['query'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: [...AUTH_METHODS],
      revocation_endpoint_auth_methods_supported: [...AUTH_METHODS],
      scopes_supported: [MCP_SCOPE],
      authorization_response_iss_parameter_supported: true,
      service_documentation: `${origin}/settings/mcp`,
    });
  };
  routes.get('/oauth-authorization-server', authorizationServer);
  routes.get('/oauth-authorization-server/api/mcp', authorizationServer);

  return routes;
};

/** Public endpoints (no session): mounted before the session middleware. */
export const createOAuthPublicRoutes = (client: Client) => {
  const routes = new Hono();
  const apiCors = cors({
    origin: '*',
    allowMethods: ['POST', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization'],
  });
  routes.use('/oauth/register', apiCors);
  routes.use('/oauth/token', apiCors);
  routes.use('/oauth/revoke', apiCors);

  // Per-IP token buckets (registered after CORS, so preflight is not counted).
  // Registration is a one-off per MCP client: 5 burst, then 1/min. Authorize
  // and token follow human/client pace: 20 burst then 1 per 3s, and 30 burst
  // then 1 per 2s. See server/rate-limit.ts for the per-instance limitation.
  routes.use(
    '/oauth/register',
    rateLimitMiddleware(
      createRateLimiter({ capacity: 5, refillIntervalMs: 60_000 }),
    ),
  );
  routes.use(
    '/oauth/authorize',
    rateLimitMiddleware(
      createRateLimiter({ capacity: 20, refillIntervalMs: 3_000 }),
    ),
  );
  routes.use(
    '/oauth/token',
    rateLimitMiddleware(
      createRateLimiter({ capacity: 30, refillIntervalMs: 2_000 }),
    ),
  );

  routes.post('/oauth/register', async (c) => {
    const body = (await c.req.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    if (!body || typeof body !== 'object') {
      return oauthError(c, 'invalid_client_metadata', 'JSON body required');
    }
    const uris = Array.isArray(body.redirect_uris) ? body.redirect_uris : [];
    if (
      !uris.length ||
      uris.length > MAX_REDIRECT_URIS ||
      !uris.every((uri) => typeof uri === 'string' && validRedirectUri(uri))
    ) {
      return oauthError(
        c,
        'invalid_redirect_uri',
        'redirect_uris must be https, http://localhost / 127.0.0.1, or an app scheme, without fragments',
      );
    }
    const method = (body.token_endpoint_auth_method ?? 'none') as AuthMethod;
    if (!AUTH_METHODS.includes(method)) {
      return oauthError(
        c,
        'invalid_client_metadata',
        'Unsupported token_endpoint_auth_method',
      );
    }
    const grantTypes = Array.isArray(body.grant_types)
      ? body.grant_types
      : ['authorization_code', 'refresh_token'];
    if (
      !grantTypes.every(
        (g) => g === 'authorization_code' || g === 'refresh_token',
      )
    ) {
      return oauthError(
        c,
        'invalid_client_metadata',
        'Unsupported grant_types',
      );
    }
    const responseTypes = Array.isArray(body.response_types)
      ? body.response_types
      : ['code'];
    if (!responseTypes.every((r) => r === 'code')) {
      return oauthError(
        c,
        'invalid_client_metadata',
        'Unsupported response_types',
      );
    }
    const name =
      typeof body.client_name === 'string' && body.client_name.trim()
        ? body.client_name.trim().slice(0, 100)
        : 'MCP client';

    // Registrations nobody ever used expire.
    await runSql(
      client,
      `DELETE FROM oauth_clients WHERE created_at < ?
         AND id NOT IN (SELECT client_id FROM oauth_grants)
         AND id NOT IN (SELECT client_id FROM oauth_codes)`,
      [inSeconds(-STALE_CLIENT_DAYS * 24 * 3600)],
    );

    const id = `pwc_${randomBytes(16).toString('base64url')}`;
    const secret = method === 'none' ? null : newSecret('pws_');
    await runSql(
      client,
      `INSERT INTO oauth_clients (id, secret_hash, name, redirect_uris, auth_method)
       VALUES (?, ?, ?, ?, ?)`,
      [id, secret ? sha(secret) : null, name, JSON.stringify(uris), method],
    );

    c.header('Cache-Control', 'no-store');

    return c.json(
      {
        client_id: id,
        client_id_issued_at: Math.floor(Date.now() / 1000),
        client_name: name,
        redirect_uris: uris,
        token_endpoint_auth_method: method,
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
        scope: MCP_SCOPE,
        ...(secret
          ? { client_secret: secret, client_secret_expires_at: 0 }
          : {}),
      },
      201,
    );
  });

  routes.get('/oauth/authorize', async (c) => {
    const parsed = await parseAuthorize(client, c, (key) => c.req.query(key));
    if (!parsed.ok) {
      return parsed.fatal
        ? errorPage(c, parsed.description)
        : c.redirect(parsed.redirect, 302);
    }
    const { params } = parsed;
    const query = new URLSearchParams({
      response_type: 'code',
      client_id: params.clientId,
      redirect_uri: params.redirectUri,
      code_challenge: params.codeChallenge,
      code_challenge_method: 'S256',
      scope: params.scope,
    });
    if (params.state !== null) {
      query.set('state', params.state);
    }
    if (params.resource) {
      query.set('resource', params.resource);
    }

    return c.redirect(`/oauth/consent?${query.toString()}`, 302);
  });

  routes.post('/oauth/token', async (c) => {
    c.header('Cache-Control', 'no-store');
    c.header('Pragma', 'no-cache');
    const form = await readForm(c);
    const clientRow = await authenticateClient(client, c, form);
    if (!clientRow) {
      return oauthError(
        c,
        'invalid_client',
        'Client authentication failed',
        401,
      );
    }

    if (form.grant_type === 'authorization_code') {
      const codeHash = sha(form.code ?? '');
      const row = await queryOne<{
        client_id: string;
        user_id: string;
        redirect_uri: string;
        code_challenge: string;
        scope: string;
        resource: string | null;
        expires_at: string;
      }>(client, 'SELECT * FROM oauth_codes WHERE code_hash = ?', [codeHash]);
      // Single use: whoever deletes the row first wins.
      const consumed =
        !!row &&
        (
          await runSql(client, 'DELETE FROM oauth_codes WHERE code_hash = ?', [
            codeHash,
          ])
        ).changes > 0;
      if (
        !row ||
        !consumed ||
        row.client_id !== clientRow.id ||
        row.expires_at < nowIso()
      ) {
        return oauthError(
          c,
          'invalid_grant',
          'Invalid or expired authorization code',
        );
      }
      if (
        form.redirect_uri !== undefined &&
        form.redirect_uri !== row.redirect_uri
      ) {
        return oauthError(c, 'invalid_grant', 'redirect_uri mismatch');
      }
      const verifier = form.code_verifier ?? '';
      if (
        !PKCE_RE.test(verifier) ||
        !sameHash(s256(verifier), row.code_challenge)
      ) {
        return oauthError(c, 'invalid_grant', 'PKCE verification failed');
      }

      return c.json(
        await issueGrant(client, {
          clientId: clientRow.id,
          userId: row.user_id,
          scope: row.scope,
          resource: row.resource,
        }),
      );
    }

    if (form.grant_type === 'refresh_token') {
      const refreshHash = sha(form.refresh_token ?? '');
      const grant = await queryOne<{
        id: string;
        client_id: string;
        scope: string;
        refresh_expires_at: string;
      }>(
        client,
        `SELECT g.id, g.client_id, g.scope, g.refresh_expires_at FROM oauth_grants g
           JOIN users u ON u.id = g.user_id WHERE g.refresh_hash = ?`,
        [refreshHash],
      );
      if (
        !grant ||
        grant.client_id !== clientRow.id ||
        grant.refresh_expires_at < nowIso()
      ) {
        return oauthError(
          c,
          'invalid_grant',
          'Invalid or expired refresh token',
        );
      }
      const access = newSecret('pwa_');
      const refresh = newSecret('pwr_');
      const rotated = (
        await runSql(
          client,
          `UPDATE oauth_grants SET access_hash = ?, access_expires_at = ?,
             refresh_hash = ?, refresh_expires_at = ? WHERE id = ? AND refresh_hash = ?`,
          [
            sha(access),
            inSeconds(ACCESS_TTL_S),
            sha(refresh),
            inSeconds(REFRESH_TTL_S),
            grant.id,
            refreshHash,
          ],
        )
      ).changes;
      if (!rotated) {
        return oauthError(c, 'invalid_grant', 'Refresh token already used');
      }

      return c.json({
        access_token: access,
        token_type: 'Bearer',
        expires_in: ACCESS_TTL_S,
        refresh_token: refresh,
        scope: grant.scope,
      } satisfies IIssued);
    }

    return oauthError(c, 'unsupported_grant_type', 'Unsupported grant_type');
  });

  routes.post('/oauth/revoke', async (c) => {
    const form = await readForm(c);
    const hash = sha(form.token ?? '');
    if (form.client_id || c.req.header('authorization')) {
      const clientRow = await authenticateClient(client, c, form);
      if (!clientRow) {
        return oauthError(
          c,
          'invalid_client',
          'Client authentication failed',
          401,
        );
      }
      await runSql(
        client,
        'DELETE FROM oauth_grants WHERE client_id = ? AND (access_hash = ? OR refresh_hash = ?)',
        [clientRow.id, hash, hash],
      );
    } else {
      await runSql(
        client,
        'DELETE FROM oauth_grants WHERE access_hash = ? OR refresh_hash = ?',
        [hash, hash],
      );
    }

    return c.body(null, 200);
  });

  return routes;
};

/** Endpoints for the signed-in web app (mounted after the session middleware). */
export const createOAuthSessionRoutes = (client: Client) => {
  const routes = new Hono();

  routes.get('/oauth/authorize/info', async (c) => {
    const parsed = await parseAuthorize(client, c, (key) => c.req.query(key));
    if (!parsed.ok) {
      return c.json({ error: parsed.description }, 400);
    }

    return c.json({
      clientName: parsed.params.clientName,
      redirectHost: redirectLabel(parsed.params.redirectUri),
      scopes: [parsed.params.scope],
    });
  });

  routes.post('/oauth/authorize/decision', async (c) => {
    // JSON only: a cross-site form post cannot send it without a CORS preflight.
    if (!(c.req.header('content-type') ?? '').includes('application/json')) {
      return c.json({ error: 'JSON body required' }, 415);
    }
    const body = (await c.req.json().catch(() => null)) as {
      params?: Record<string, unknown>;
      approve?: unknown;
    } | null;
    const raw = body?.params ?? {};
    const parsed = await parseAuthorize(client, c, (key) =>
      typeof raw[key] === 'string' ? (raw[key] as string) : undefined,
    );
    if (!parsed.ok) {
      return parsed.fatal
        ? c.json({ error: parsed.description }, 400)
        : c.json({ redirect: parsed.redirect });
    }
    const { params } = parsed;
    if (body?.approve !== true) {
      return c.json({
        redirect: withQuery(params.redirectUri, {
          error: 'access_denied',
          error_description: 'The user denied access',
          state: params.state,
          iss: publicOrigin(c),
        }),
      });
    }
    const code = newSecret('pwo_');
    await runSql(
      client,
      `INSERT INTO oauth_codes (code_hash, client_id, user_id, redirect_uri, code_challenge,
         scope, resource, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        sha(code),
        params.clientId,
        c.get('userId'),
        params.redirectUri,
        params.codeChallenge,
        params.scope,
        params.resource,
        inSeconds(CODE_TTL_S),
      ],
    );
    await runSql(client, 'DELETE FROM oauth_codes WHERE expires_at < ?', [
      nowIso(),
    ]);

    return c.json({
      redirect: withQuery(params.redirectUri, {
        code,
        state: params.state,
        iss: publicOrigin(c),
      }),
    });
  });

  routes.get('/oauth/connections', async (c) => {
    const rows = await queryAll<{
      id: string;
      name: string;
      redirect_uris: string;
      connected_at: string;
      last_used_at: string | null;
    }>(
      client,
      `SELECT c.id, c.name, c.redirect_uris, MIN(g.created_at) AS connected_at,
           MAX(g.last_used_at) AS last_used_at
         FROM oauth_grants g JOIN oauth_clients c ON c.id = g.client_id
         WHERE g.user_id = ? AND g.refresh_expires_at > ?
         GROUP BY c.id ORDER BY connected_at DESC`,
      [c.get('userId'), nowIso()],
    );

    return c.json(
      rows.map((row) => {
        let redirectHost = '';
        try {
          const uris = JSON.parse(row.redirect_uris) as string[];
          redirectHost = uris[0] ? redirectLabel(uris[0]) : '';
        } catch {
          redirectHost = '';
        }

        return {
          clientId: row.id,
          name: row.name,
          redirectHost,
          connectedAt: row.connected_at,
          lastUsedAt: row.last_used_at,
        };
      }),
    );
  });

  routes.delete('/oauth/connections/:clientId', async (c) => {
    const userId = c.get('userId');
    const clientId = c.req.param('clientId');
    await withWriteTx(client, async (tx) => {
      await runSql(
        tx,
        'DELETE FROM oauth_grants WHERE user_id = ? AND client_id = ?',
        [userId, clientId],
      );
      await runSql(
        tx,
        'DELETE FROM oauth_codes WHERE user_id = ? AND client_id = ?',
        [userId, clientId],
      );
    });

    return c.body(null, 204);
  });

  return routes;
};
