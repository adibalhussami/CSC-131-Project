import { NextResponse } from "next/server";
import { apiAuth, searchParamsOf, filterError } from "@/lib/apiAuth";
import { computeMetrics } from "@/lib/metrics";
import { parseFilter, searchRecords } from "@/lib/records";

// Same numbers as the dashboard, with the same filter params:
// building, driverName, wasteStream, from, to (YYYY-MM-DD, campus time).
export async function GET(req: Request) {
  const auth = await apiAuth(req, "read");
  if (auth.error) return auth.error;
  const sp = searchParamsOf(req);
  const bad = filterError(sp);
  if (bad) return bad;
  const filter = parseFilter(sp);
  return NextResponse.json({ filter, ...computeMetrics(await searchRecords(filter)) });
}
