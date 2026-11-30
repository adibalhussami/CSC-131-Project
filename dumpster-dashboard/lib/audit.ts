import { headers } from "next/headers";
import { Prisma } from "@prisma/client";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";

export type AuditActor = { id?: number; name: string; role: string };
export type AuditOptions = {
  target?: string;
  detail?: unknown;
  // Defaults to the signed-in user. Pass it when there is no session yet
  // (failed sign-ins) or the caller is the API key.
  actor?: AuditActor;
};

// First hop of x-forwarded-for is the client on Vercel; it's spoofable
// elsewhere, so treat it as a hint, not proof.
export async function clientIp(): Promise<string | null> {
  try {
    const h = await headers();
    return h.get("x-forwarded-for")?.split(",")[0].trim() || h.get("x-real-ip") || null;
  } catch {
    return null;
  }
}

// Records an audit event. Never throws: a failed audit write must not break
// the sign-in or API call it describes.
export async function audit(action: string, opts: AuditOptions = {}): Promise<void> {
  try {
    let actor = opts.actor;
    if (!actor) {
      const s = await getSession();
      actor = s ? { id: s.uid, name: s.username, role: s.role } : { name: "anonymous", role: "ANONYMOUS" };
    }
    await db.auditLog.create({
      data: {
        action: action.slice(0, 100),
        actorId: actor.id ?? null,
        actorName: actor.name.slice(0, 100),
        role: actor.role,
        target: opts.target?.slice(0, 200) ?? null,
        detail: opts.detail == null ? undefined : (JSON.parse(JSON.stringify(opts.detail)) as Prisma.InputJsonValue),
        ip: await clientIp(),
      },
    });
  } catch (e) {
    console.error(`[audit] failed to record "${action}":`, e);
  }
}
