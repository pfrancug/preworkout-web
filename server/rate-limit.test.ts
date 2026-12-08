import { Hono } from 'hono';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { createRateLimiter, rateLimitMiddleware } from './rate-limit.ts';

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(1_000_000_000);
});

afterEach(() => {
  vi.useRealTimers();
});

const advance = (ms: number): void => {
  vi.setSystemTime(Date.now() + ms);
};

describe('createRateLimiter token bucket', () => {
  test('allows up to capacity, then denies with retryAfterSeconds', () => {
    const take = createRateLimiter({ capacity: 2, refillIntervalMs: 1000 });

    expect(take('ip')).toEqual({ allowed: true, retryAfterSeconds: 0 });
    expect(take('ip')).toEqual({ allowed: true, retryAfterSeconds: 0 });
    expect(take('ip')).toEqual({ allowed: false, retryAfterSeconds: 1 });
    expect(take('ip')).toEqual({ allowed: false, retryAfterSeconds: 1 });
  });

  test('buckets are independent per key', () => {
    const take = createRateLimiter({ capacity: 1, refillIntervalMs: 1000 });

    expect(take('a')).toEqual({ allowed: true, retryAfterSeconds: 0 });
    expect(take('a').allowed).toBe(false);
    expect(take('b')).toEqual({ allowed: true, retryAfterSeconds: 0 });
    expect(take('b').allowed).toBe(false);
  });

  test('refills one token per refillIntervalMs (partial refill still denies)', () => {
    const take = createRateLimiter({ capacity: 2, refillIntervalMs: 1000 });

    take('ip');
    take('ip');
    expect(take('ip').allowed).toBe(false);

    advance(500);
    expect(take('ip')).toEqual({ allowed: false, retryAfterSeconds: 1 });

    advance(500);
    expect(take('ip')).toEqual({ allowed: true, retryAfterSeconds: 0 });
    // Only the one refilled token: the bucket is empty again.
    expect(take('ip').allowed).toBe(false);
  });

  test('refill is capped at capacity after a long idle period', () => {
    const take = createRateLimiter({ capacity: 2, refillIntervalMs: 1000 });

    take('ip');
    take('ip');
    advance(60_000);

    expect(take('ip').allowed).toBe(true);
    expect(take('ip').allowed).toBe(true);
    expect(take('ip')).toEqual({ allowed: false, retryAfterSeconds: 1 });
  });

  test('retryAfterSeconds scales with refillIntervalMs', () => {
    const take = createRateLimiter({
      capacity: 1,
      refillIntervalMs: 10_000,
    });

    expect(take('ip').allowed).toBe(true);
    expect(take('ip')).toEqual({ allowed: false, retryAfterSeconds: 10 });

    advance(10_000);
    expect(take('ip')).toEqual({ allowed: true, retryAfterSeconds: 0 });
  });
});

describe('rateLimitMiddleware', () => {
  test('passes while tokens remain, then 429 with Retry-After; XFF first hop is the key', async () => {
    const take = createRateLimiter({ capacity: 1, refillIntervalMs: 5000 });
    const app = new Hono();
    app.use('*', rateLimitMiddleware(take));
    app.get('/thing', (c) => c.json({ ok: true }));

    const first = await app.request('/thing', {
      headers: { 'x-forwarded-for': '203.0.113.7, 10.0.0.1' },
    });
    expect(first.status).toBe(200);

    // Same first hop (different proxy chain) hits the same bucket.
    const second = await app.request('/thing', {
      headers: { 'x-forwarded-for': '203.0.113.7, 10.0.0.2' },
    });
    expect(second.status).toBe(429);
    expect(second.headers.get('retry-after')).toBe('5');
    expect(await second.json()).toEqual({
      error: 'rate_limited',
      error_description: 'Too many requests',
    });

    // A different client IP has its own bucket.
    const other = await app.request('/thing', {
      headers: { 'x-forwarded-for': '198.51.100.9' },
    });
    expect(other.status).toBe(200);

    // After one refill interval the first client is allowed again.
    advance(5000);
    const refilled = await app.request('/thing', {
      headers: { 'x-forwarded-for': '203.0.113.7' },
    });
    expect(refilled.status).toBe(200);
  });
});
