// OAuth authorize request parsing and validation (extracted verbatim
// from server/oauth.ts).
import type { Executor } from './sql.ts';
import type { Context } from 'hono';

import {
  MCP_SCOPE,
  mcpResource,
  normalizeResource,
  PKCE_RE,
  publicOrigin,
  withQuery,
} from './oauth-helpers.ts';
import { clientRedirectUris, getClient } from './oauth-store.ts';

// Authorization request

export interface IAuthorizeParams {
  clientId: string;
  clientName: string;
  redirectUri: string;
  state: string | null;
  codeChallenge: string;
  scope: string;
  resource: string | null;
}

export type ParsedAuthorize =
  | { ok: true; params: IAuthorizeParams }
  /** Cannot redirect back (unknown client / redirect_uri): show the error here. */
  | { ok: false; fatal: true; description: string }
  | { ok: false; fatal: false; redirect: string; description: string };

export const parseAuthorize = async (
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
