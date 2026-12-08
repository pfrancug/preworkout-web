import type { Client } from '@libsql/client';

import { createClient } from '@libsql/client';
import { Hono } from 'hono';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from 'vitest';

import { createAuth } from './auth.ts';

const SCRUBBED_KEYS = [
  'APPLE_TEAM_ID',
  'APPLE_BUNDLE_ID',
  'APPLE_SERVICES_ID',
  'APPLE_SIGNIN_KEY_ID',
  'APPLE_SIGNIN_PRIVATE_KEY',
  'VERCEL',
  'PREWORKOUT_LAN',
  'SESSION_SECRET',
] as const;

let client: Client | null = null;
let savedEnv: Record<string, string | undefined> = {};

const connEnv = (remoteAddress: string) =>
  ({
    incoming: {
      socket: {
        remoteAddress,
        remotePort: 12345,
        remoteFamily: remoteAddress.includes(':') ? 'IPv6' : 'IPv4',
      },
    },
  }) as Record<string, unknown>;

const buildApp = () => {
  const auth = createAuth(client!);
  const app = new Hono<{ Variables: { userId: string } }>();
  app.use('*', auth.middleware);
  app.get('/protected', (c) => c.json({ userId: c.get('userId') }));

  return app;
};

beforeAll(() => {
  client = createClient({ url: ':memory:' });
});

afterAll(() => {
  client?.close();
  client = null;
});

beforeEach(() => {
  savedEnv = Object.fromEntries(
    SCRUBBED_KEYS.map((key) => [key, process.env[key]]),
  );
  for (const key of SCRUBBED_KEYS) {
    delete process.env[key];
  }
});

afterEach(() => {
  for (const key of SCRUBBED_KEYS) {
    if (savedEnv[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = savedEnv[key];
    }
  }
});

describe('ownerBypass (local dev without Apple config)', () => {
  test('loopback socket addresses are allowed', async () => {
    const app = buildApp();

    for (const remoteAddress of [
      '127.0.0.1',
      '127.0.0.53',
      '::1',
      '::ffff:127.0.0.1',
    ]) {
      const res = await app.request(
        '/protected',
        undefined,
        connEnv(remoteAddress),
      );
      expect(res.status, remoteAddress).toBe(200);
      expect(await res.json()).toEqual({ userId: 'owner-user' });
    }
  });

  test('non-loopback socket addresses are denied', async () => {
    const app = buildApp();

    for (const remoteAddress of [
      '192.168.1.20',
      '::ffff:192.168.1.20',
      '203.0.113.7',
    ]) {
      const res = await app.request(
        '/protected',
        undefined,
        connEnv(remoteAddress),
      );
      expect(res.status, remoteAddress).toBe(401);
      expect(await res.json()).toEqual({ error: 'Unauthorized' });
    }
  });

  test('missing connection info (in-process) is denied (fail closed)', async () => {
    const app = buildApp();
    const res = await app.request('/protected');
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'Unauthorized' });
  });

  test('PREWORKOUT_LAN=1 allows non-loopback and missing conninfo', async () => {
    process.env.PREWORKOUT_LAN = '1';
    const app = buildApp();

    const remote = await app.request(
      '/protected',
      undefined,
      connEnv('192.168.1.20'),
    );
    expect(remote.status).toBe(200);

    const inProcess = await app.request('/protected');
    expect(inProcess.status).toBe(200);
    expect(await inProcess.json()).toEqual({ userId: 'owner-user' });
  });

  test('PREWORKOUT_LAN values other than exact "1" do not allow', async () => {
    const app = buildApp();

    for (const value of ['0', 'true', '', 'yes']) {
      process.env.PREWORKOUT_LAN = value;
      const res = await app.request(
        '/protected',
        undefined,
        connEnv('192.168.1.20'),
      );
      expect(res.status, `PREWORKOUT_LAN=${value}`).toBe(401);
    }
  });

  test('no bypass when auth is required (Vercel env set), even on loopback', async () => {
    process.env.VERCEL = '1';
    const app = buildApp();

    const res = await app.request(
      '/protected',
      undefined,
      connEnv('127.0.0.1'),
    );
    expect(res.status).toBe(401);
  });

  test('no bypass when Apple native is configured, even on loopback', async () => {
    process.env.APPLE_BUNDLE_ID = 'com.example.preworkout';
    const app = buildApp();

    const res = await app.request(
      '/protected',
      undefined,
      connEnv('127.0.0.1'),
    );
    expect(res.status).toBe(401);
  });
});

describe('SESSION_SECRET strength (assertStrongSessionSecret via createAuth)', () => {
  test('rejects a short secret', () => {
    process.env.SESSION_SECRET = 'short-secret';
    expect(() => createAuth(client!)).toThrow(/SESSION_SECRET is too weak/);
  });

  test('rejects a long but low-entropy secret', () => {
    process.env.SESSION_SECRET = 'a'.repeat(40);
    expect(() => createAuth(client!)).toThrow(/SESSION_SECRET is too weak/);
  });

  test('allows an unset or empty secret (local dev without Apple)', () => {
    delete process.env.SESSION_SECRET;
    expect(() => createAuth(client!)).not.toThrow();
    process.env.SESSION_SECRET = '';
    expect(() => createAuth(client!)).not.toThrow();
  });

  test('allows a strong secret of at least 32 characters', () => {
    process.env.SESSION_SECRET = 'abcd1234efgh5678ijkl9012mnop3456';
    expect(() => createAuth(client!)).not.toThrow();
  });
});
