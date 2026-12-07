/**
 * Sign in with Apple helpers (node:crypto only, no extra dependency).
 *
 * Env (Vercel):
 *   APPLE_TEAM_ID             Apple Developer Team ID
 *   APPLE_BUNDLE_ID           iOS app bundle id (audience of native identity tokens)
 *   APPLE_SERVICES_ID         Services ID used by the web flow (client_id + audience)
 *   APPLE_SIGNIN_KEY_ID       Key ID of the Sign in with Apple .p8 key
 *   APPLE_SIGNIN_PRIVATE_KEY  .p8 contents (PEM; literal `\n` allowed)
 *
 * Missing values only disable the matching flow.
 */
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createPrivateKey,
  createPublicKey,
  hkdfSync,
  type JsonWebKey,
  randomBytes,
  sign,
  verify,
} from 'node:crypto';

const APPLE_ISSUER = 'https://appleid.apple.com';

const env = (name: string): string => process.env[name]?.trim() ?? '';

export const appleConfig = () => ({
  teamId: env('APPLE_TEAM_ID'),
  bundleId: env('APPLE_BUNDLE_ID'),
  servicesId: env('APPLE_SERVICES_ID'),
  keyId: env('APPLE_SIGNIN_KEY_ID'),
  privateKey: env('APPLE_SIGNIN_PRIVATE_KEY').replace(/\\n/g, '\n'),
});

/** Can mint a client_secret (code exchange / token revoke). */
export const appleKeyConfigured = (): boolean => {
  const c = appleConfig();

  return !!(c.teamId && c.keyId && c.privateKey);
};

/** Web "Sign in with Apple" button can work. */
export const appleWebEnabled = (): boolean =>
  appleKeyConfigured() && !!appleConfig().servicesId;

/** Native iOS identity tokens can be verified. */
export const appleNativeEnabled = (): boolean => !!appleConfig().bundleId;

// JWT helpers

const b64urlJson = (value: unknown): string =>
  Buffer.from(JSON.stringify(value)).toString('base64url');

const parseJwtPart = (part: string): Record<string, unknown> =>
  JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as Record<
    string,
    unknown
  >;

/** ES256 client_secret for Apple's token / revoke endpoints (valid 5 min). */
const appleClientSecret = (clientId: string): string => {
  const c = appleConfig();
  const iat = Math.floor(Date.now() / 1000);
  const input = `${b64urlJson({ alg: 'ES256', kid: c.keyId })}.${b64urlJson({
    iss: c.teamId,
    iat,
    exp: iat + 300,
    aud: APPLE_ISSUER,
    sub: clientId,
  })}`;
  const signature = sign('sha256', Buffer.from(input), {
    key: createPrivateKey(c.privateKey),
    dsaEncoding: 'ieee-p1363',
  });

  return `${input}.${signature.toString('base64url')}`;
};

type AppleJwk = JsonWebKey & { kid: string };

let jwksCache: { keys: AppleJwk[]; fetchedAt: number } | null = null;

const appleKeys = async (forceRefresh: boolean): Promise<AppleJwk[]> => {
  if (
    !forceRefresh &&
    jwksCache &&
    Date.now() - jwksCache.fetchedAt < 3600 * 1000
  ) {
    return jwksCache.keys;
  }
  const res = await fetch(`${APPLE_ISSUER}/auth/keys`);
  if (!res.ok) {
    throw new Error(`Apple keys HTTP ${res.status}`);
  }
  const body = (await res.json()) as { keys: AppleJwk[] };
  jwksCache = { keys: body.keys, fetchedAt: Date.now() };

  return body.keys;
};

export interface IAppleIdentity {
  sub: string;
  email: string | null;
  emailVerified: boolean;
}

/**
 * Verifies an Apple identity token (RS256, issuer, audience, expiry, nonce).
 * `nonce` = the value that must appear in the token (web: raw nonce; native:
 * sha256 hex of the raw nonce the app generated). When a nonce is expected it
 * must match exactly; when omitted the check is skipped, which keeps legacy
 * native clients that do not send a nonce yet able to sign in.
 */
export const verifyAppleIdToken = async (
  idToken: string,
  audiences: string[],
  nonce?: string,
): Promise<IAppleIdentity> => {
  const parts = idToken.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed identity token');
  }
  const header = parseJwtPart(parts[0]);
  if (header.alg !== 'RS256' || typeof header.kid !== 'string') {
    throw new Error('Unsupported identity token');
  }
  let jwk = (await appleKeys(false)).find((k) => k.kid === header.kid);
  if (!jwk) {
    jwk = (await appleKeys(true)).find((k) => k.kid === header.kid);
  }
  if (!jwk) {
    throw new Error('Unknown Apple key');
  }
  const ok = verify(
    'sha256',
    Buffer.from(`${parts[0]}.${parts[1]}`),
    createPublicKey({ key: jwk, format: 'jwk' }),
    Buffer.from(parts[2], 'base64url'),
  );
  if (!ok) {
    throw new Error('Bad identity token signature');
  }
  const claims = parseJwtPart(parts[1]);
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (claims.iss !== APPLE_ISSUER) {
    throw new Error('Bad identity token issuer');
  }
  if (!aud.some((a) => typeof a === 'string' && audiences.includes(a))) {
    throw new Error('Bad identity token audience');
  }
  if (
    typeof claims.exp !== 'number' ||
    claims.exp * 1000 < Date.now() - 60_000
  ) {
    throw new Error('Identity token expired');
  }
  if (nonce !== undefined && (nonce === '' || claims.nonce !== nonce)) {
    throw new Error('Bad identity token nonce');
  }
  if (typeof claims.sub !== 'string' || !claims.sub) {
    throw new Error('Identity token without subject');
  }

  return {
    sub: claims.sub,
    email: typeof claims.email === 'string' ? claims.email : null,
    emailVerified:
      claims.email_verified === true || claims.email_verified === 'true',
  };
};

/** Exchanges an authorization code; returns the refresh token (if any). */
export const exchangeAppleCode = async (
  code: string,
  clientId: string,
  redirectUri?: string,
): Promise<string | null> => {
  const form = new URLSearchParams({
    client_id: clientId,
    client_secret: appleClientSecret(clientId),
    code,
    grant_type: 'authorization_code',
  });
  if (redirectUri) {
    form.set('redirect_uri', redirectUri);
  }
  const res = await fetch(`${APPLE_ISSUER}/auth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form,
  });
  if (!res.ok) {
    throw new Error(`Apple token exchange HTTP ${res.status}`);
  }
  const body = (await res.json()) as { refresh_token?: string };

  return body.refresh_token ?? null;
};

/** Revokes a refresh token (required by Apple on account deletion). */
export const revokeAppleToken = async (
  refreshToken: string,
  clientId: string,
): Promise<void> => {
  const res = await fetch(`${APPLE_ISSUER}/auth/revoke`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: appleClientSecret(clientId),
      token: refreshToken,
      token_type_hint: 'refresh_token',
    }),
  });
  if (!res.ok) {
    throw new Error(`Apple revoke HTTP ${res.status}`);
  }
};

// Refresh token at rest (AES-256-GCM).
// v2 envelope: `v2.<base64url(salt(16) + iv(12) + tag(16) + data)>` with the
// key derived per encryption via HKDF-SHA256 over SESSION_SECRET and a random
// salt. Legacy `g1.` ciphertexts (key = plain SHA-256 of the prefixed secret)
// stay readable so existing Apple refresh tokens keep working; new writes use
// v2, so stored tokens migrate lazily on the next write (code exchange).

const HKDF_INFO = 'preworkout-apple-aes256gcm-v2';
const SALT_BYTES = 16;
const IV_BYTES = 12;
const TAG_BYTES = 16;

const legacyKey = (secret: string): Buffer =>
  createHash('sha256').update(`preworkout-apple:${secret}`).digest();

const hkdfKey = (secret: string, salt: Buffer): Buffer =>
  Buffer.from(
    hkdfSync(
      'sha256',
      Buffer.from(secret, 'utf8'),
      salt,
      Buffer.from(HKDF_INFO, 'utf8'),
      32,
    ),
  );

const decryptWithKey = (
  key: Buffer,
  headerBytes: number,
  raw: Buffer,
): string => {
  const decipher = createDecipheriv(
    'aes-256-gcm',
    key,
    raw.subarray(headerBytes, headerBytes + IV_BYTES),
  );
  decipher.setAuthTag(
    raw.subarray(headerBytes + IV_BYTES, headerBytes + IV_BYTES + TAG_BYTES),
  );

  return Buffer.concat([
    decipher.update(raw.subarray(headerBytes + IV_BYTES + TAG_BYTES)),
    decipher.final(),
  ]).toString('utf8');
};

export const encryptSecret = (plain: string, secret: string): string => {
  const salt = randomBytes(SALT_BYTES);
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', hkdfKey(secret, salt), iv);
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);

  return `v2.${Buffer.concat([salt, iv, cipher.getAuthTag(), data]).toString('base64url')}`;
};

export const decryptSecret = (value: string, secret: string): string | null => {
  try {
    if (value.startsWith('v2.')) {
      const raw = Buffer.from(value.slice(3), 'base64url');
      if (raw.length < SALT_BYTES + IV_BYTES + TAG_BYTES) {
        return null;
      }
      const salt = raw.subarray(0, SALT_BYTES);

      return decryptWithKey(
        hkdfKey(secret, Buffer.from(salt)),
        SALT_BYTES,
        raw,
      );
    }
    if (!value.startsWith('g1.')) {
      return null;
    }
    const raw = Buffer.from(value.slice(3), 'base64url');

    return decryptWithKey(legacyKey(secret), 0, raw);
  } catch {
    return null;
  }
};
