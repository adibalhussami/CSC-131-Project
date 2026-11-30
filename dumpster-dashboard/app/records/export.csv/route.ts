import type { NextRequest } from "next/server";
import { getSession, isStaff } from "@/lib/auth";
import { recordsToCsv } from "@/lib/csv";
import { parseFilter, parseTableQuery, searchRecordsSorted } from "@/lib/records";
import { dayKey } from "@/lib/time";

// Exports every record matching the table's filters and quick search, in the
// table's sort order (all pages, not just the one on screen).
export async function GET(req: NextRequest) {
  if (!isStaff(await getSession())) return Response.redirect(new URL("/login", req.url));
  const sp = Object.fromEntries(req.nextUrl.searchParams);
  const records = await searchRecordsSorted(parseFilter(sp), parseTableQuery(sp));
  return new Response(recordsToCsv(records), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="pickup-records-${dayKey(new Date())}.csv"`,
      "X-Record-Count": String(records.length),
    },
  });
}
