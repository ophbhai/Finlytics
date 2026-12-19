import type { NextFunction, Request, Response } from 'express';
import type { AuthRequest } from './auth.ts';

interface Bucket {
  count: number;
  resetAt: number;
}

export interface RateLimitOptions {
  /** Unique name so different routes keep separate counters. */
  name: string;
  windowMs: number;
  /** Allowed requests per window for anonymous callers (keyed by IP). */
  max: number;
  /** Allowed requests per window for signed-in users (keyed by uid). Defaults to max × 3. */
  maxAuthed?: number;
}

const buckets = new Map<string, Bucket>();

// Drop expired buckets so the map cannot grow without bound.
setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
}, 60_000).unref();

/**
 * Small dependency-free fixed-window limiter. Place it AFTER optionalAuth so signed-in
 * users get their own, higher quota. In-memory, so it is per-instance: swap for Redis
 * if you ever run more than one server instance.
 */
export function rateLimit(options: RateLimitOptions) {
  const maxAuthed = options.maxAuthed ?? options.max * 3;
  return (req: Request, res: Response, next: NextFunction): void => {
    const uid = (req as AuthRequest).user?.uid;
    const identity = uid ? `u:${uid}` : `ip:${req.ip ?? 'unknown'}`;
    const limit = uid ? maxAuthed : options.max;
    const key = `${options.name}|${identity}`;
    const now = Date.now();

    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + options.windowMs };
      buckets.set(key, bucket);
    }
    bucket.count += 1;

    const remaining = Math.max(0, limit - bucket.count);
    res.setHeader('X-RateLimit-Limit', String(limit));
    res.setHeader('X-RateLimit-Remaining', String(remaining));

    if (bucket.count > limit) {
      const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfter));
      res.status(429).json({
        error: `Too many requests. Please wait ${retryAfter}s and try again.`,
      });
      return;
    }
    next();
  };
}
