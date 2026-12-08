import { Hono } from 'hono';
import { afterEach, describe, expect, test } from 'vitest';

import { aiEnabled, blockAiWhenDisabled, isAiPath } from './features.ts';

let savedAiEnabled: string | undefined;

const setAiEnabled = (value: string | undefined): void => {
  if (value === undefined) {
    delete process.env.AI_ENABLED;
  } else {
    process.env.AI_ENABLED = value;
  }
};

afterEach(() => {
  if (savedAiEnabled === undefined) {
    delete process.env.AI_ENABLED;
  } else {
    process.env.AI_ENABLED = savedAiEnabled;
  }
});

describe('aiEnabled (fail-closed exact-true)', () => {
  const cases: ReadonlyArray<[string, string | undefined, boolean]> = [
    ['undefined', undefined, false],
    ['empty string', '', false],
    ['false', 'false', false],
    ['FALSE', 'FALSE', false],
    ['false with spaces', ' false ', false],
    ['true', 'true', true],
    ['TRUE', 'TRUE', true],
    ['TRUE with spaces', ' TRUE ', true],
    ['True mixed case', 'True', true],
    ['0', '0', false],
    ['1', '1', false],
    ['no', 'no', false],
    ['yes', 'yes', false],
    ['typo flase', 'flase', false],
    ['typo tru', 'tru', false],
    ['truex suffix', 'truex', false],
  ];

  for (const [label, value, expected] of cases) {
    test(`AI_ENABLED=${label} -> ${expected}`, () => {
      savedAiEnabled = process.env.AI_ENABLED;
      setAiEnabled(value);
      expect(aiEnabled()).toBe(expected);
    });
  }
});

describe('blockAiWhenDisabled', () => {
  const buildApp = () => {
    const app = new Hono();
    app.use('*', blockAiWhenDisabled);
    app.get('/api/ai/status', (c) => c.json({ ok: true }));
    app.get('/api/system', (c) => c.json({ ok: true }));
    app.get('/api/people/:personId/ai/jobs', (c) => c.json({ ok: true }));
    app.get('/api/people/:personId/plans/:planId/ai/adjust', (c) =>
      c.json({ ok: true }),
    );
    app.get('/api/health', (c) => c.json({ ok: true }));
    app.get('/api/people', (c) => c.json({ ok: true }));

    return app;
  };

  test('AI paths 404 and non-AI paths pass when AI_ENABLED is empty', async () => {
    savedAiEnabled = process.env.AI_ENABLED;
    setAiEnabled('');
    const app = buildApp();

    for (const path of [
      '/api/ai/status',
      '/api/system',
      '/api/people/person-1/ai/jobs',
      '/api/people/person-1/plans/plan-1/ai/adjust',
    ]) {
      const res = await app.request(path);
      expect(res.status, path).toBe(404);
      expect(await res.json()).toEqual({
        error: 'AI is disabled on this deployment',
      });
    }

    for (const path of ['/api/health', '/api/people']) {
      const res = await app.request(path);
      expect(res.status, path).toBe(200);
    }
  });

  test('AI paths pass through when AI_ENABLED=true', async () => {
    savedAiEnabled = process.env.AI_ENABLED;
    setAiEnabled('true');
    const app = buildApp();

    for (const path of [
      '/api/ai/status',
      '/api/system',
      '/api/people/person-1/ai/jobs',
      '/api/people/person-1/plans/plan-1/ai/adjust',
    ]) {
      const res = await app.request(path);
      expect(res.status, path).toBe(200);
    }
  });

  test('isAiPath covers system and nested ai segments only', () => {
    expect(isAiPath('/api/system')).toBe(true);
    expect(isAiPath('/api/ai/status')).toBe(true);
    expect(isAiPath('/api/people/p1/ai/chat')).toBe(true);
    expect(isAiPath('/api/people/p1/plans/x/ai/adjust')).toBe(true);
    expect(isAiPath('/api/health')).toBe(false);
    expect(isAiPath('/api/systematic')).toBe(false);
    expect(isAiPath('/api/people/p1/proposals')).toBe(false);
    expect(isAiPath('/api/people/p1/settings')).toBe(false);
  });
});
