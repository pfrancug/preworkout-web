// OAuth public endpoints: dynamic client registration, authorize
// redirect, token and revocation (extracted verbatim from
// server/oauth.ts; re-exported by ./oauth.ts).
import type { AuthMethod } from './oauth-helpers.ts';
import type { IIssued } from './oauth-store.ts';
import type { Client } from '@libsql/client';

import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { randomBytes } from 'node:crypto';

import { parseAuthorize } from './oauth-authorize.ts';
import {
  ACCESS_TTL_S,
  AUTH_METHODS,
  errorPage,
  inSeconds,
  MAX_REDIRECT_URIS,
  MCP_SCOPE,
  newSecret,
  nowIso,
  oauthError,
  PKCE_RE,
  readForm,
  REFRESH_TTL_S,
  s256,
  sameHash,
  sha,
  STALE_CLIENT_DAYS,
  validRedirectUri,
} from './oauth-helpers.ts';
import { authenticateClient, issueGrant } from './oauth-store.ts';
import { createRateLimiter, rateLimitMiddleware } from './rate-limit.ts';
import { queryOne, runSql } from './sql.ts';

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
