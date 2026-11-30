import { createHash, randomBytes } from "node:crypto";

// Pure rules for staff accounts (no database), so they can be unit-tested.

export const MIN_PASSWORD = 8;
export const RESET_MINUTES = 30;
export const INVITE_DAYS = 7;

// "name@school.edu": one @, no spaces, a dot in the domain. Deliberately
// simple; the real check is whether the reset email arrives.
export function normalizeEmail(v: unknown): string | null {
  const s = typeof v === "string" ? v.trim().toLowerCase() : "";
  return s.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? s : null;
}

// Lowercase letters, digits, dots, dashes and underscores; 3–32 characters.
export function normalizeUsername(v: unknown): string | null {
  const s = typeof v === "string" ? v.trim().toLowerCase() : "";
  return /^[a-z0-9][a-z0-9._-]{2,31}$/.test(s) ? s : null;
}

export function passwordProblem(password: string, confirm: string): string | null {
  if (password.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters.`;
  if (password.length > 200) return "That password is too long.";
  if (password !== confirm) return "The two passwords don't match.";
  return null;
}

// A token goes in the emailed link; only its hash is stored.
export function newToken() {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashToken(token) };
}
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
export const looksLikeToken = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{43}$/.test(v);

export type TokenState = "ok" | "used" | "expired";
export function tokenState(t: { expiresAt: Date; usedAt: Date | null }, now = new Date()): TokenState {
  if (t.usedAt) return "used";
  return t.expiresAt <= now ? "expired" : "ok";
}

type StaffChange = { kind: "delete" | "deactivate" | "demote" };
// Why an admin can't make this change, or null when it's allowed. Keeps at
// least one active admin and stops admins locking themselves out.
export function staffChangeBlocked(
  change: StaffChange["kind"],
  target: { id: number; role: string; active: boolean },
  actorId: number | undefined,
  activeAdmins: number,
): string | null {
  if (target.id === actorId) {
    return change === "delete" ? "You can't delete your own account."
      : change === "deactivate" ? "You can't deactivate your own account."
        : "You can't change your own role. Ask another admin.";
  }
  if (target.role === "ADMIN" && target.active && activeAdmins <= 1) {
    return "This is the only active admin. Make someone else an admin first.";
  }
  return null;
}
