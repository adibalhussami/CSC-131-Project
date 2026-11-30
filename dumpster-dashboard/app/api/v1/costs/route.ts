import { NextResponse } from "next/server";
import { apiAuth, searchParamsOf, filterError } from "@/lib/apiAuth";
import { computeCostMetrics, rankBuildingsByCost } from "@/lib/costMetrics";
import { getCostRates } from "@/lib/costs";
import { invoiceTotals, searchInvoices } from "@/lib/invoices";
import { parseFilter, searchRecords } from "@/lib/records";

// Cost page numbers for the same filters. `ranking` is per building across
// all waste streams, highest estimated cost first.
export async function GET(req: Request) {
  const auth = await apiAuth(req, "read");
  if (auth.error) return auth.error;
  const sp = searchParamsOf(req);
  const bad = filterError(sp);
  if (bad) return bad;
  const filter = parseFilter(sp);
  const [records, rates, invoices] = await Promise.all([searchRecords(filter), getCostRates(), searchInvoices(filter)]);
  const m = computeCostMetrics(records, filter, rates);
  const inv = invoiceTotals(invoices);
  return NextResponse.json({
    filter, rates, ...m,
    ranking: rankBuildingsByCost(m.costByBuilding),
    invoiced: { total: inv.total, count: invoices.length, byBuilding: inv.byBuilding, differenceFromEstimate: Math.round((inv.total - m.totalActualCost) * 100) / 100 },
  });
}
