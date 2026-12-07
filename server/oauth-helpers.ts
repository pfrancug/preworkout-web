// OAuth helpers: constants/types, hashing and time primitives, origin
// and redirect URI helpers, and small HTTP helpers (extracted verbatim
// from server/oauth.ts).
import type { Context } from 'hono';

import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export const MCP_SCOPE = 'mcp:read';

export const ACCESS_TTL_S = 60 * 60;
export const REFRESH_TTL_S = 60 * 24 * 60 * 60;
export const CODE_TTL_S = 10 * 60;
export const STALE_CLIENT_DAYS = 30;
export const MAX_REDIRECT_URIS = 10;
export const AUTH_METHODS = [
  'none',
  'client_secret_post',
  'client_secret_basic',
] as const;
export type AuthMethod = (typeof AUTH_METHODS)[number];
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
export const PKCE_RE = /^[A-Za-z0-9\-._~]{43,128}$/;

export const sha = (value: string): string =>
  createHash('sha256').update(value).digest('hex');

export const sameHash = (a: string, b: string): boolean => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);

  return x.length === y.length && timingSafeEqual(x, y);
};

export const newSecret = (prefix: string): string =>
  `${prefix}${randomBytes(32).toString('base64url')}`;

export const nowIso = (): string => new Date().toISOString();

export const inSeconds = (seconds: number): string =>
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
export const redirectLabel = (raw: string): string => {
  try {
    const url = new URL(raw);

    return url.host || url.protocol.replace(/:$/, '');
  } catch {
    return raw;
  }
};

// Query / resource helpers

export const withQuery = (
  base: string,
  params: Record<string, string | null>,
) => {
  const url = new URL(base);
  for (const [key, value] of Object.entries(params)) {
    if (value !== null) {
      url.searchParams.set(key, value);
    }
  }

  return url.toString();
};

export const normalizeResource = (value: string): string =>
  value.replace(/\/+$/, '');

export const oauthError = (
  c: Context,
  error: string,
  description: string,
  status: 400 | 401 = 400,
) => {
  c.header('Cache-Control', 'no-store');

  return c.json({ error, error_description: description }, status);
};

export const errorPage = (c: Context, description: string) =>
  c.html(
    `<!doctype html><meta charset="utf-8"><title>PreWorkout</title><body style="font-family:system-ui;padding:2rem"><h1>Authorization error</h1><p>${description.replace(/[<>&"]/g, '')}</p></body>`,
    400,
  );

export const readForm = async (c: Context): Promise<Record<string, string>> => {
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

export const s256 = (verifier: string): string =>
  createHash('sha256').update(verifier).digest('base64url');
