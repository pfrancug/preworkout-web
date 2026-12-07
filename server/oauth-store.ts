// OAuth store: oauth_clients / oauth_grants persistence and client
// authentication (extracted verbatim from server/oauth.ts).
import type { AuthMethod } from './oauth-helpers.ts';
import type { Executor } from './sql.ts';
import type { Context } from 'hono';

import { randomUUID } from 'node:crypto';

import {
  ACCESS_TTL_S,
  inSeconds,
  newSecret,
  nowIso,
  REFRESH_TTL_S,
  sameHash,
  sha,
} from './oauth-helpers.ts';
import { queryOne, runSql } from './sql.ts';

// Storage

export interface ClientRow {
  id: string;
  secret_hash: string | null;
  name: string;
  redirect_uris: string;
  auth_method: AuthMethod;
  created_at: string;
}

export const getClient = async (
  exec: Executor,
  id: string,
): Promise<ClientRow | null> =>
  (await queryOne<ClientRow>(exec, 'SELECT * FROM oauth_clients WHERE id = ?', [
    id,
  ])) ?? null;

export const clientRedirectUris = (client: ClientRow): string[] => {
  try {
    const value: unknown = JSON.parse(client.redirect_uris);

    return Array.isArray(value)
      ? value.filter((item): item is string => typeof item === 'string')
      : [];
  } catch {
    return [];
  }
};

export interface IIssued {
  access_token: string;
  token_type: 'Bearer';
  expires_in: number;
  refresh_token: string;
  scope: string;
}

export const issueGrant = async (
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

/** Client of a token / revoke request (Basic header or body), checked against its auth method. */
export const authenticateClient = async (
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
