import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import pkg from "@/package.json";

export const dynamic = "force-dynamic";

const DB_TIMEOUT_MS = 3_000;

// Public liveness/readiness check for uptime monitors. Reports only whether
// the database answers, never connection details or other config.
export async function GET() {
  const started = Date.now();
  let dbOk = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      db.$queryRaw`SELECT 1`,
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("timeout")), DB_TIMEOUT_MS); }),
    ]);
    dbOk = true;
  } catch (e) {
    console.error("[health] database check failed:", e instanceof Error ? e.message : e);
  } finally {
    clearTimeout(timer);
  }
  return NextResponse.json(
    {
      status: dbOk ? "ok" : "degraded",
      database: dbOk ? "ok" : "unreachable",
      dbLatencyMs: dbOk ? Date.now() - started : null,
      version: pkg.version,
      commit: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 12) ?? null,
      time: new Date().toISOString(),
    },
    { status: dbOk ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
