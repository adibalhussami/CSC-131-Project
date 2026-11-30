import { NextResponse } from "next/server";
import { apiAuth, apiError, auditApi, jsonBody, searchParamsOf, filterError } from "@/lib/apiAuth";
import { getBuildingNames } from "@/lib/buildings";
import { db } from "@/lib/db";
import { invoiceTotals, parseInvoiceInput, searchInvoices, serializeInvoice } from "@/lib/invoices";
import { parseFilter } from "@/lib/records";

// Filters: building, wasteStream, from, to (invoice date, YYYY-MM-DD).
export async function GET(req: Request) {
  const auth = await apiAuth(req, "read");
  if (auth.error) return auth.error;
  const sp = searchParamsOf(req);
  const bad = filterError(sp);
  if (bad) return bad;
  const filter = parseFilter(sp);
  const invoices = await searchInvoices(filter);
  return NextResponse.json({ filter, ...invoiceTotals(invoices), invoices: invoices.map(serializeInvoice) });
}

export async function POST(req: Request) {
  const auth = await apiAuth(req, "write");
  if (auth.error) return auth.error;
  const { body, error } = await jsonBody(req);
  if (error) return error;
  const parsed = parseInvoiceInput(body, await getBuildingNames());
  if ("error" in parsed) return apiError(400, parsed.error);
  const invoice = await db.invoice.create({ data: parsed.data });
  await auditApi(auth.actor, "api.invoice.create", { target: `invoice:${invoice.id}`, detail: { amountUsd: invoice.amountUsd, building: invoice.building } });
  return NextResponse.json({ invoice: serializeInvoice(invoice) }, { status: 201 });
}
