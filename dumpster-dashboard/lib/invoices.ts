import type { Invoice, Prisma, WasteStream } from "@prisma/client";
import { db } from "@/lib/db";
import { WASTE_STREAMS, type Filter } from "@/lib/records";
import { addDays, dayKey, parseDay } from "@/lib/time";

const MAX_INVOICE_USD = 10_000_000;
const round2 = (n: number) => Math.round(n * 100) / 100;

// Same building/stream/date filters as pickups; the date range applies to the
// invoice date. Driver doesn't apply to invoices.
export function invoiceWhere(f: Filter): Prisma.InvoiceWhereInput {
  const from = parseDay(f.from);
  const to = parseDay(f.to);
  return {
    building: f.building,
    wasteStream: f.wasteStream,
    invoiceDate: { gte: from ?? undefined, lt: to ? addDays(to, 1) : undefined },
  };
}

export function searchInvoices(f: Filter) {
  return db.invoice.findMany({ where: invoiceWhere(f), orderBy: [{ invoiceDate: "desc" }, { id: "desc" }] });
}

export const CAMPUS_WIDE = "Campus-wide";

export function invoiceTotals(invoices: Invoice[]) {
  const by = new Map<string, { building: string; total: number; count: number }>();
  for (const i of invoices) {
    const b = i.building ?? CAMPUS_WIDE;
    const row = by.get(b) ?? { building: b, total: 0, count: 0 };
    row.total += i.amountUsd;
    row.count++;
    by.set(b, row);
  }
  return {
    total: round2(invoices.reduce((s, i) => s + i.amountUsd, 0)),
    byBuilding: [...by.values()].map(r => ({ ...r, total: round2(r.total) })).sort((a, b) => b.total - a.total),
  };
}

// Accepts form fields or a JSON body (amountUsd may be a number or a string).
const text = (v: unknown, max: number) => (typeof v === "string" || typeof v === "number" ? String(v).trim().slice(0, max) : "");

export function parseInvoiceInput(raw: Record<string, unknown>, buildings: string[]):
  { data: Prisma.InvoiceCreateInput } | { error: string } {
  const invoiceDate = parseDay(text(raw.invoiceDate, 10));
  if (!invoiceDate) return { error: "invoiceDate must be YYYY-MM-DD." };
  const ps = text(raw.periodStart, 10);
  const pe = text(raw.periodEnd, 10);
  const periodStart = ps ? parseDay(ps) : null;
  const periodEnd = pe ? parseDay(pe) : null;
  if ((ps && !periodStart) || (pe && !periodEnd)) return { error: "Service period dates must be YYYY-MM-DD." };
  if (periodStart && periodEnd && periodEnd < periodStart) return { error: "Service period ends before it starts." };

  const building = text(raw.building, 120) || null;
  if (building && !buildings.includes(building)) return { error: "Unknown building." };
  const stream = text(raw.wasteStream, 20) || null;
  if (stream && !WASTE_STREAMS.includes(stream as WasteStream)) return { error: "Unknown waste stream." };

  const amount = Number(text(raw.amountUsd, 20).replace(/[$,]/g, ""));
  if (!text(raw.amountUsd, 20) || !Number.isFinite(amount) || amount <= 0 || amount > MAX_INVOICE_USD) {
    return { error: "Amount must be a positive dollar amount." };
  }

  return {
    data: {
      invoiceNumber: text(raw.invoiceNumber, 60) || null,
      vendor: text(raw.vendor, 100) || null,
      invoiceDate, periodStart, periodEnd, building,
      wasteStream: stream as WasteStream | null,
      amountUsd: round2(amount),
      notes: text(raw.notes, 500) || null,
    },
  };
}

export function serializeInvoice(i: Invoice) {
  return {
    ...i,
    invoiceDate: dayKey(i.invoiceDate),
    periodStart: i.periodStart ? dayKey(i.periodStart) : null,
    periodEnd: i.periodEnd ? dayKey(i.periodEnd) : null,
    createdAt: i.createdAt.toISOString(),
  };
}
