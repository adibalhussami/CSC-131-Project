import { describe, expect, it } from "vitest";
import { checkEnv, validateEnv } from "@/lib/env";

const good = { NODE_ENV: "production", DATABASE_URL: "postgresql://u:p@host/db", AUTH_SECRET: "x".repeat(32) };

describe("checkEnv", () => {
  it("passes a complete production config", () => {
    expect(checkEnv(good)).toEqual([]);
  });

  it("flags missing or malformed required vars as fatal", () => {
    const names = checkEnv({ NODE_ENV: "production", DATABASE_URL: "mysql://x" }).filter(p => p.fatal).map(p => p.name);
    expect(names).toEqual(["DATABASE_URL", "AUTH_SECRET"]);
    expect(() => validateEnv({ NODE_ENV: "production" })).toThrow(/DATABASE_URL/);
  });

  it("warns about a short secret only in production", () => {
    expect(checkEnv({ ...good, AUTH_SECRET: "short" })).toMatchObject([{ name: "AUTH_SECRET", fatal: false }]);
    expect(checkEnv({ ...good, NODE_ENV: "development", AUTH_SECRET: "short" })).toEqual([]);
  });

  it("warns about a short API key", () => {
    expect(checkEnv({ ...good, ADMIN_API_KEY: "abc" })).toMatchObject([{ name: "ADMIN_API_KEY", fatal: false }]);
  });
});
