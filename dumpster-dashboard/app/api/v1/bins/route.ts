import { NextResponse } from "next/server";
import { apiAuth } from "@/lib/apiAuth";
import { db } from "@/lib/db";

export async function GET(req: Request) {
  const auth = await apiAuth(req, "read");
  if (auth.error) return auth.error;
  return NextResponse.json({ bins: await db.bin.findMany({ orderBy: { code: "asc" } }) });
}
