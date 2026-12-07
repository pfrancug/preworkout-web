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
import type { Context } from 'hono';

import { Hono } from 'hono';
import { cors } from 'hono/cors';

import {
  AUTH_METHODS,
  MCP_SCOPE,
  mcpResource,
  publicOrigin,
} from './oauth-helpers.ts';

// Public surface re-exported here so existing callers keep importing
// from ./oauth.ts; implementations live in the ./oauth-*.ts modules.
export {
  MCP_SCOPE,
  mcpResource,
  publicOrigin,
  resourceMetadataUrl,
  validRedirectUri,
} from './oauth-helpers.ts';
export { createOAuthPublicRoutes } from './oauth-public.ts';
export { createOAuthSessionRoutes } from './oauth-session.ts';
export { verifyAccessToken } from './oauth-store.ts';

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
