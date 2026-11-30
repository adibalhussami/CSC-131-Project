import { beforeEach, describe, expect, it } from "vitest";
import { isRateLimited, rateLimit, rateLimitHeaders, resetRateLimits } from "@/lib/rateLimit";

describe("rateLimit", () => {
  beforeEach(() => resetRateLimits());

  it("allows up to the limit per window, then blocks", () => {
    const t = 1_000_000;
    expect([1, 2, 3].map(() => rateLimit("k", 3, 60_000, t).ok)).toEqual([true, true, true]);
    const blocked = rateLimit("k", 3, 60_000, t + 1);
    expect(blocked).toMatchObject({ ok: false, remaining: 0 });
    expect(rateLimitHeaders(blocked, t + 1)["Retry-After"]).toBe("60");
    expect(rateLimit("other", 3, 60_000, t).ok).toBe(true);
  });

  it("resets after the window", () => {
    const t = 5_000_000;
    rateLimit("k", 1, 1_000, t);
    expect(rateLimit("k", 1, 1_000, t + 500).ok).toBe(false);
    expect(rateLimit("k", 1, 1_000, t + 1_000).ok).toBe(true);
  });
});

describe("isRateLimited", () => {
  beforeEach(() => resetRateLimits());

  it("checks without counting", () => {
    const t = 9_000_000;
    expect(isRateLimited("f", 2, t)).toBe(false);
    rateLimit("f", 2, 60_000, t);
    expect(isRateLimited("f", 2, t)).toBe(false);
    rateLimit("f", 2, 60_000, t);
    expect(isRateLimited("f", 2, t)).toBe(true);
    expect(isRateLimited("f", 2, t + 60_000)).toBe(false);
  });
});
