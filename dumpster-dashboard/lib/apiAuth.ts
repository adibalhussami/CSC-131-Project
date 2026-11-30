import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import type { WasteStream } from "@prisma/client";
import { audit, type AuditOptions } from "@/lib/audit";
import { getSession, isStaff } from "@/lib/auth";
import { WASTE_STREAMS } from "@/lib/records";
import { parseDay } from "@/lib/time";

export type ApiActor = { kind: "key" } | { kind: "session"; username: string; role: "ADMIN" | "EMPLOYEE"; uid?: number };
type Result = { actor: ApiActor; error?: undefined } | { actor?: undefined; error: NextResponse };

export const apiError = (status: number, error: string) => NextResponse.json({ error }, { status });

// Hash both sides first so timingSafeEqual gets equal-length buffers and the
// key's length isn't leaked either.
function keyMatches(given: string, expected: string) {
  const h = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(h(given), h(expected));
}

// `read`: any signed-in staff member or the API key. `write`: admins or the key.
// Key auth is off unless ADMIN_API_KEY is set. Session writes are safe from
// cross-site forms because the cookie is SameSite=Lax and write endpoints
// only accept JSON bodies.
export async function apiAuth(req: Request, need: "read" | "write"): Promise<Result> {
  const header = req.headers.get("authorization");
  if (header) {
    const key = process.env.ADMIN_API_KEY;
    const m = /^Bearer\s+(.+)$/i.exec(header.trim());
    if (!key || !m || !keyMatches(m[1], key)) {
      await audit("api.auth.failure", { actor: { name: "api-key", role: "ANONYMOUS" }, target: new URL(req.url).pathname });
      return { error: apiError(401, "Invalid API key.") };
    }
    return { actor: { kind: "key" } };
  }
  const s = await getSession();
  if (!s) return { error: apiError(401, "Sign in or send Authorization: Bearer <ADMIN_API_KEY>.") };
  if (!isStaff(s)) return { error: apiError(403, "Staff only.") };
  if (need === "write" && s.role !== "ADMIN") return { error: apiError(403, "Admins only.") };
  return { actor: { kind: "session", username: s.username, role: s.role as "ADMIN" | "EMPLOYEE", uid: s.uid } };
}

// Audit an API write as the caller (the API key or the signed-in user).
export function auditApi(actor: ApiActor, action: string, opts: Omit<AuditOptions, "actor"> = {}) {
  return audit(action, {
    ...opts,
    actor: actor.kind === "key" ? { name: "api-key", role: "API_KEY" } : { id: actor.uid, name: actor.username, role: actor.role },
  });
}

export const isAdminActor = (a: ApiActor) => a.kind === "key" || a.role === "ADMIN";

// Parses a JSON object body, or returns a 400/415 response.
export async function jsonBody(req: Request): Promise<{ body: Record<string, unknown>; error?: undefined } | { body?: undefined; error: NextResponse }> {
  if (!req.headers.get("content-type")?.toLowerCase().includes("application/json")) {
    return { error: apiError(415, "Send a JSON body with Content-Type: application/json.") };
  }
  try {
    const body = await req.json();
    if (body && typeof body === "object" && !Array.isArray(body)) return { body };
  } catch { /* fall through */ }
  return { error: apiError(400, "Body must be a JSON object.") };
}

export const searchParamsOf = (req: Request) => Object.fromEntries(new URL(req.url).searchParams);

export function parseId(id: string) {
  const n = Number(id);
  return Number.isInteger(n) && n > 0 ? n : null;
}

// parseFilter silently drops bad values; the API reports them instead.
export function filterError(sp: Record<string, string>) {
  for (const k of ["from", "to"]) if (sp[k] && !parseDay(sp[k])) return apiError(400, `${k} must be YYYY-MM-DD.`);
  if (sp.wasteStream && !WASTE_STREAMS.includes(sp.wasteStream as WasteStream)) return apiError(400, `wasteStream must be one of ${WASTE_STREAMS.join(", ")}.`);
  return null;
}
