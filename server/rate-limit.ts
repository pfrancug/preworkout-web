/**
 * In-memory token-bucket rate limiter, keyed by client IP.
 *
 * Limitation: buckets live in this process only. Under serverless (Vercel)
 * each function instance has its own buckets and they reset on cold start,
 * so the effective limit is per-instance, not global. This stops naive
 * abuse (open client registration, token-endpoint brute force, MCP spam)
 * but a global limit would need a shared store. Behind Vercel the client
 * IP is taken from `X-Forwarded-For`; locally a spoofed header only
 * affects the caller's own bucket.
 */
import type { Context, MiddlewareHandler } from 'hono';

export interface IRateLimitOptions {
  /** Burst size: how many tokens a bucket can hold at most. */
  capacity: number;
  /** Milliseconds to refill one token (sustained rate: 1000 / this per second). */
  refillIntervalMs: number;
}

export interface IRateLimitResult {
  allowed: boolean;
  /** Seconds until the next token is available; 0 when allowed. */
  retryAfterSeconds: number;
}

export type RateLimiter = (key: string) => IRateLimitResult;

interface IBucket {
  tokens: number;
  updatedAt: number;
}

const MAX_TRACKED_KEYS = 10_000;
const UNKNOWN_IP = 'unknown';

/** Client IP of the request (`X-Forwarded-For` first hop, then `X-Real-IP`). */
export const clientIp = (c: Context): string => {
  const forwarded = c.req.header('x-forwarded-for')?.split(',')[0].trim();

  return forwarded || c.req.header('x-real-ip')?.trim() || UNKNOWN_IP;
};

export const createRateLimiter = (options: IRateLimitOptions): RateLimiter => {
  const buckets = new Map<string, IBucket>();

  const refilledTokens = (bucket: IBucket, now: number): number =>
    Math.min(
      options.capacity,
      bucket.tokens +
        Math.max(0, now - bucket.updatedAt) / options.refillIntervalMs,
    );

  // Bound memory: drop buckets that refilled to full, then oldest entries.
  const prune = (now: number) => {
    for (const [key, bucket] of buckets) {
      if (refilledTokens(bucket, now) >= options.capacity) {
        buckets.delete(key);
      }
    }
    while (buckets.size >= MAX_TRACKED_KEYS) {
      const oldest = buckets.keys().next().value;
      if (oldest === undefined) {
        break;
      }
      buckets.delete(oldest);
    }
  };

  return (key: string): IRateLimitResult => {
    const now = Date.now();
    let bucket = buckets.get(key);
    if (!bucket) {
      if (buckets.size >= MAX_TRACKED_KEYS) {
        prune(now);
      }
      bucket = { tokens: options.capacity, updatedAt: now };
      buckets.set(key, bucket);
    }
    bucket.tokens = refilledTokens(bucket, now);
    bucket.updatedAt = now;
    if (bucket.tokens >= 1) {
      bucket.tokens -= 1;

      return { allowed: true, retryAfterSeconds: 0 };
    }
    const waitMs = (1 - bucket.tokens) * options.refillIntervalMs;

    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil(waitMs / 1000)),
    };
  };
};

/** `429` with `Retry-After` once the caller's bucket is empty. */
export const rateLimitMiddleware =
  (take: RateLimiter): MiddlewareHandler =>
  async (c, next) => {
    const result = take(clientIp(c));
    if (!result.allowed) {
      c.header('Cache-Control', 'no-store');
      c.header('Retry-After', String(result.retryAfterSeconds));

      return c.json(
        { error: 'rate_limited', error_description: 'Too many requests' },
        429,
      );
    }

    return next();
  };
