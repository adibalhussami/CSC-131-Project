import { NextResponse } from "next/server";
import { apiAuth, apiError, searchParamsOf, filterError } from "@/lib/apiAuth";
import { parseFilter, searchRecords, statusOf } from "@/lib/records";

const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 500;

// Filtered pickups, newest first. Photos are never included.
export async function GET(req: Request) {
  const auth = await apiAuth(req, "read");
  if (auth.error) return auth.error;
  const sp = searchParamsOf(req);
  const bad = filterError(sp);
  if (bad) return bad;
  const limit = sp.limit === undefined ? DEFAULT_LIMIT : Number(sp.limit);
  const offset = sp.offset === undefined ? 0 : Number(sp.offset);
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) return apiError(400, `limit must be 1-${MAX_LIMIT}.`);
  if (!Number.isInteger(offset) || offset < 0) return apiError(400, "offset must be 0 or more.");

  const filter = parseFilter(sp);
  const all = await searchRecords(filter);
  return NextResponse.json({
    filter, total: all.length, limit, offset,
    records: all.slice(offset, offset + limit).map(r => ({ ...r, status: statusOf(r.fullnessPercent) })),
  });
}
