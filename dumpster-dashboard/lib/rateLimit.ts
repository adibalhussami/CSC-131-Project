// Fixed-window, in-memory rate limiter.
//
// Limitation: counters live in this server instance's memory. On Vercel each
// serverless/edge instance has its own counters and they reset on cold start,
// so this is a speed bump against scripted abuse, not a hard global limit.
// Account lockout (failedLogins/lockedUntil in the database) is the real
// brute-force protection for sign-ins. For a strict global limit, swap the Map
// for a shared store such as Upstash Redis.

type Window = { count: number; resetAt: number };
const buckets = new Map<string, Window>();
const MAX_KEYS = 10_000;

export type RateLimitResult = { ok: boolean; remaining: number; resetAt: number; limit: number };

export function rateLimit(key: string, limit: number, windowMs: number, now = Date.now()): RateLimitResult {
  let w = buckets.get(key);
  if (!w || w.resetAt <= now) {
    if (buckets.size >= MAX_KEYS) sweep(now);
    w = { count: 0, resetAt: now + windowMs };
    buckets.set(key, w);
  }
  w.count++;
  return { ok: w.count <= limit, remaining: Math.max(0, limit - w.count), resetAt: w.resetAt, limit };
}

// Drops expired windows; if every key is still live, drops the oldest half so
// a flood of distinct keys can't grow memory without bound.
function sweep(now: number) {
  for (const [k, w] of buckets) if (w.resetAt <= now) buckets.delete(k);
  if (buckets.size < MAX_KEYS) return;
  let n = Math.floor(buckets.size / 2);
  for (const k of buckets.keys()) {
    if (n-- <= 0) break;
    buckets.delete(k);
  }
}

export function resetRateLimits() {
  buckets.clear();
}

export function rateLimitHeaders(r: RateLimitResult, now = Date.now()): Record<string, string> {
  const h: Record<string, string> = {
    "X-RateLimit-Limit": String(r.limit),
    "X-RateLimit-Remaining": String(r.remaining),
    "X-RateLimit-Reset": String(Math.ceil(r.resetAt / 1000)),
  };
  if (!r.ok) h["Retry-After"] = String(Math.max(1, Math.ceil((r.resetAt - now) / 1000)));
  return h;
}

// True if `key` has used up its window, without counting this check. For
// limits that should only count failures (sign-in attempts).
export function isRateLimited(key: string, limit: number, now = Date.now()) {
  const w = buckets.get(key);
  return !!w && w.resetAt > now && w.count >= limit;
}
