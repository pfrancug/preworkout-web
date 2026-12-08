import { createCipheriv, createHash, randomBytes } from 'node:crypto';
import { describe, expect, test } from 'vitest';

import { decryptSecret, encryptSecret } from './apple.ts';

// Test-only secret (never a real SESSION_SECRET). The legacy `g1.` envelope
// is rebuilt here from the same primitives apple.ts reads: key =
// sha256(`preworkout-apple:${secret}`), payload = iv(12) + tag(16) + data.
const SECRET = 'test-only-kdf-secret-value-0123456789';

const legacyEncrypt = (plain: string, secret: string): string => {
  const key = createHash('sha256')
    .update(`preworkout-apple:${secret}`)
    .digest();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);

  return `g1.${Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64url')}`;
};

describe('decryptSecret dual-read (legacy g1 + v2 HKDF)', () => {
  test('legacy g1 ciphertext decrypts to the original plain text', () => {
    const encrypted = legacyEncrypt('apple-refresh-token-legacy', SECRET);
    expect(encrypted.startsWith('g1.')).toBe(true);
    expect(decryptSecret(encrypted, SECRET)).toBe('apple-refresh-token-legacy');
  });

  test('legacy g1 with the wrong secret returns null', () => {
    const encrypted = legacyEncrypt('apple-refresh-token-legacy', SECRET);
    expect(
      decryptSecret(encrypted, 'a-different-test-secret-value'),
    ).toBeNull();
  });

  test('v2 round-trip: encryptSecret output decrypts with the same secret', () => {
    const encrypted = encryptSecret('apple-refresh-token-v2', SECRET);
    expect(encrypted.startsWith('v2.')).toBe(true);
    expect(decryptSecret(encrypted, SECRET)).toBe('apple-refresh-token-v2');
  });

  test('v2 encryptions are salted: same plain text encrypts differently', () => {
    const first = encryptSecret('same-plain', SECRET);
    const second = encryptSecret('same-plain', SECRET);
    expect(first).not.toBe(second);
    expect(decryptSecret(first, SECRET)).toBe('same-plain');
    expect(decryptSecret(second, SECRET)).toBe('same-plain');
  });

  test('v2 with the wrong secret returns null', () => {
    const encrypted = encryptSecret('apple-refresh-token-v2', SECRET);
    expect(
      decryptSecret(encrypted, 'a-different-test-secret-value'),
    ).toBeNull();
  });

  test('tampered v2 ciphertext returns null', () => {
    const encrypted = encryptSecret('apple-refresh-token-v2', SECRET);
    const raw = Buffer.from(encrypted.slice('v2.'.length), 'base64url');
    raw[raw.length - 1] = (raw[raw.length - 1] ?? 0) ^ 0xff;
    const tampered = `v2.${raw.toString('base64url')}`;
    expect(decryptSecret(tampered, SECRET)).toBeNull();
  });

  test('unknown prefixes and garbage return null', () => {
    expect(decryptSecret('garbage', SECRET)).toBeNull();
    expect(decryptSecret('', SECRET)).toBeNull();
    expect(decryptSecret('v9.whatever', SECRET)).toBeNull();
    expect(decryptSecret('v2.short', SECRET)).toBeNull();
  });
});
