import { NextResponse } from "next/server";
import { apiAuth } from "@/lib/apiAuth";
import { getLocations } from "@/lib/buildings";

export async function GET(req: Request) {
  const auth = await apiAuth(req, "read");
  if (auth.error) return auth.error;
  return NextResponse.json({ locations: await getLocations() });
}
