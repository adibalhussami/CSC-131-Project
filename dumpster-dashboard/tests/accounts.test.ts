import { describe, expect, it } from "vitest";
import {
  hashToken, looksLikeToken, newToken, normalizeEmail, normalizeUsername, passwordProblem, staffChangeBlocked, tokenState,
} from "@/lib/accounts";
import { datePresets, describeRange, rangeDates } from "@/lib/metrics";

describe("normalizeEmail", () => {
  it("lowercases and trims valid addresses", () => {
    expect(normalizeEmail("  Jane.Doe@CSUS.edu ")).toBe("jane.doe@csus.edu");
  });
  it("rejects anything that isn't name@domain.tld", () => {
    for (const bad of ["", "jane", "jane@", "@csus.edu", "jane@csus", "ja ne@csus.edu", "a@b@c.com", null, 42]) {
      expect(normalizeEmail(bad)).toBeNull();
    }
  });
});

describe("normalizeUsername", () => {
  it("accepts 3–32 lowercase letters, digits, dots, dashes, underscores", () => {
    expect(normalizeUsername("Maria.Gonzalez")).toBe("maria.gonzalez");
    expect(normalizeUsername("ops_lead-2")).toBe("ops_lead-2");
  });
  it("rejects short, long or odd usernames", () => {
    for (const bad of ["ab", "a".repeat(33), ".dot", "has space", "émile", "x@y.com"]) expect(normalizeUsername(bad)).toBeNull();
  });
});

describe("passwordProblem", () => {
  it("needs 8+ characters and a matching confirmation", () => {
    expect(passwordProblem("short", "short")).toMatch(/at least 8/);
    expect(passwordProblem("longenough", "different")).toMatch(/don't match/);
    expect(passwordProblem("longenough", "longenough")).toBeNull();
  });
});

describe("reset tokens", () => {
  it("are random, URL-safe and stored only as a hash", () => {
    const a = newToken();
    const b = newToken();
    expect(a.token).not.toBe(b.token);
    expect(looksLikeToken(a.token)).toBe(true);
    expect(a.hash).toBe(hashToken(a.token));
    expect(a.hash).not.toContain(a.token);
  });
  it("rejects malformed tokens before touching the database", () => {
    expect(looksLikeToken("abc")).toBe(false);
    expect(looksLikeToken(`${"a".repeat(42)}!`)).toBe(false);
    expect(looksLikeToken(undefined)).toBe(false);
  });
  it("work once and only until they expire", () => {
    const now = new Date("2026-11-30T12:00:00Z");
    const later = new Date("2026-11-30T12:30:00Z");
    expect(tokenState({ expiresAt: later, usedAt: null }, now)).toBe("ok");
    expect(tokenState({ expiresAt: now, usedAt: null }, now)).toBe("expired");
    expect(tokenState({ expiresAt: later, usedAt: now }, now)).toBe("used");
  });
});

describe("staffChangeBlocked", () => {
  const admin = { id: 1, role: "ADMIN", active: true };
  const employee = { id: 2, role: "EMPLOYEE", active: true };

  it("stops admins removing or demoting themselves", () => {
    expect(staffChangeBlocked("delete", admin, 1, 3)).toMatch(/your own/);
    expect(staffChangeBlocked("deactivate", admin, 1, 3)).toMatch(/your own/);
    expect(staffChangeBlocked("demote", admin, 1, 3)).toMatch(/your own role/);
  });
  it("keeps at least one active admin", () => {
    expect(staffChangeBlocked("delete", admin, 9, 1)).toMatch(/only active admin/);
    expect(staffChangeBlocked("demote", admin, 9, 1)).toMatch(/only active admin/);
    expect(staffChangeBlocked("delete", admin, 9, 2)).toBeNull();
  });
  it("allows changes to other employees", () => {
    expect(staffChangeBlocked("delete", employee, 1, 1)).toBeNull();
    expect(staffChangeBlocked("deactivate", { ...admin, active: false }, 9, 1)).toBeNull();
  });
});

describe("date presets", () => {
  const today = "2026-11-29";
  const byId = Object.fromEntries(datePresets(today).map(p => [p.id, p]));

  it("cover this month and the whole of last month", () => {
    expect(byId.month).toMatchObject({ from: "2026-11-01", to: today });
    expect(byId.lastMonth).toMatchObject({ from: "2026-10-01", to: "2026-10-31" });
    expect(datePresets("2026-01-15").find(p => p.id === "lastMonth")).toMatchObject({ from: "2025-12-01", to: "2025-12-31" });
  });
  it("name presets, and show exact dates for anything else", () => {
    expect(describeRange(byId["30d"], today)).toBe("Last 30 days");
    expect(rangeDates(byId["30d"])).toBe("Oct 31 – Nov 29, 2026");
    expect(describeRange({ from: "2025-12-20", to: "2026-01-05" }, today)).toBe("Dec 20, 2025 – Jan 5, 2026");
  });
});
