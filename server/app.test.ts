import type { Client } from '@libsql/client';

import { createClient } from '@libsql/client';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from 'vitest';

import { PLANS_IN_USE } from '../shared/features.ts';
import { createApp } from './app.ts';
import { migrate } from './db.ts';
import { createPerson } from './repository.ts';

const ENV_KEYS = [
  'AI_ENABLED',
  'PREWORKOUT_LAN',
  'VERCEL',
  'APPLE_TEAM_ID',
  'APPLE_BUNDLE_ID',
  'APPLE_SERVICES_ID',
  'APPLE_SIGNIN_KEY_ID',
  'APPLE_SIGNIN_PRIVATE_KEY',
  'SESSION_SECRET',
  'MIGRATIONS_DIR',
] as const;

let client: Client | null = null;
let personId = '';
let savedEnv: Record<string, string | undefined> = {};

const scrubEnv = (): void => {
  savedEnv = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));
  for (const key of ENV_KEYS) {
    delete process.env[key];
  }
};

beforeAll(async () => {
  scrubEnv();
  client = createClient({ url: ':memory:' });
  await migrate(client);
  await client.execute({
    sql: 'INSERT OR IGNORE INTO users (id) VALUES (?)',
    args: ['owner-user'],
  });
  const person = await createPerson(client, 'owner-user', { name: 'Owner' });
  personId = person.id;
}, 120_000);

afterAll(() => {
  client?.close();
  client = null;
});

beforeEach(() => {
  scrubEnv();
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = savedEnv[key];
    }
  }
});

describe('alias parity (/api == /api/v1)', () => {
  test('GET /api/health equals GET /api/v1/health (AI off)', async () => {
    const app = createApp(client!);

    const legacy = await app.request('/api/health');
    const versioned = await app.request('/api/v1/health');

    expect(legacy.status).toBe(200);
    expect(versioned.status).toBe(legacy.status);
    const legacyBody = await legacy.json();
    expect(legacyBody).toEqual({ ok: true, ai: false });
    expect(await versioned.json()).toEqual(legacyBody);
  });

  test('authed route is 401-identical on both prefixes (no bypass)', async () => {
    const app = createApp(client!);

    const legacy = await app.request('/api/people');
    const versioned = await app.request('/api/v1/people');

    expect(legacy.status).toBe(401);
    expect(versioned.status).toBe(401);
    const legacyBody = await legacy.json();
    expect(legacyBody).toEqual({ error: 'Unauthorized' });
    expect(await versioned.json()).toEqual(legacyBody);
  });
});

describe('AI mount gating (fail-closed)', () => {
  test('empty AI_ENABLED: AI paths 404 on legacy prefix, health reports ai:false', async () => {
    process.env.AI_ENABLED = '';
    process.env.PREWORKOUT_LAN = '1';
    const app = createApp(client!);

    for (const path of [
      '/api/ai/status',
      '/api/system',
      `/api/people/${personId}/ai/jobs`,
      `/api/people/${personId}/ai/chat`,
    ]) {
      const res = await app.request(path);
      expect(res.status, path).toBe(404);
      expect(await res.json()).toEqual({
        error: 'AI is disabled on this deployment',
      });
    }

    const health = await app.request('/api/health');
    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({ ok: true, ai: false });
  });

  test('unset AI_ENABLED: AI paths 404 on the alias-normalized /api/v1 prefix', async () => {
    process.env.PREWORKOUT_LAN = '1';
    const app = createApp(client!);

    for (const path of [
      '/api/v1/ai/status',
      '/api/v1/system',
      `/api/v1/people/${personId}/ai/jobs`,
    ]) {
      const res = await app.request(path);
      expect(res.status, path).toBe(404);
      expect(await res.json()).toEqual({
        error: 'AI is disabled on this deployment',
      });
    }
  });

  test('AI_ENABLED=true: per-person AI route passes the gate (mount + middleware)', async () => {
    process.env.AI_ENABLED = 'true';
    process.env.PREWORKOUT_LAN = '1';
    const app = createApp(client!);

    const health = await app.request('/api/health');
    expect(await health.json()).toEqual({ ok: true, ai: true });

    const jobs = await app.request(`/api/people/${personId}/ai/jobs`);
    expect(jobs.status).toBe(200);
    expect(await jobs.json()).toEqual([]);
  });
});

describe('proposals gating (PLANS_IN_USE=false)', () => {
  test('plan proposals and adjust are 403 while PLANS_IN_USE is false', async () => {
    expect(PLANS_IN_USE).toBe(false);
    process.env.AI_ENABLED = 'true';
    process.env.PREWORKOUT_LAN = '1';
    const app = createApp(client!);

    const list = await app.request(
      `/api/people/${personId}/plans/plan-1/proposals`,
    );
    expect(list.status).toBe(403);
    expect(await list.json()).toEqual({
      error: 'Plan adjustment is disabled',
    });

    const adjust = await app.request(
      `/api/people/${personId}/plans/plan-1/ai/adjust`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      },
    );
    expect(adjust.status).toBe(403);
    expect(await adjust.json()).toEqual({
      error: 'Plan adjustment is disabled',
    });
  });

  test('proposal accept/reject are 403 while PLANS_IN_USE is false (alias too)', async () => {
    process.env.AI_ENABLED = 'true';
    process.env.PREWORKOUT_LAN = '1';
    const app = createApp(client!);

    for (const path of [
      `/api/people/${personId}/proposals/42/accept`,
      `/api/v1/people/${personId}/proposals/42/reject`,
    ]) {
      const res = await app.request(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      expect(res.status, path).toBe(403);
    }
  });
});
