// OAuth session endpoints: authorize info/decision and connected apps
// (extracted verbatim from server/oauth.ts; re-exported by ./oauth.ts).
import type { Client } from '@libsql/client';

import { Hono } from 'hono';

import { parseAuthorize } from './oauth-authorize.ts';
import {
  CODE_TTL_S,
  inSeconds,
  newSecret,
  nowIso,
  publicOrigin,
  redirectLabel,
  sha,
  withQuery,
} from './oauth-helpers.ts';
import { queryAll, runSql, withWriteTx } from './sql.ts';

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
