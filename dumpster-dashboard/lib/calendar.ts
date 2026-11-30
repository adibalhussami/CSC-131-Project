import { db } from "@/lib/db";
import { needsAttention } from "@/lib/records";
import { taskInclude } from "@/lib/tasks";
import { addDays, dayKey, parseDay } from "@/lib/time";

export type Month = { y: number; m: number }; // m is 1-12

const pad = (n: number) => String(n).padStart(2, "0");
export const monthKey = ({ y, m }: Month) => `${y}-${pad(m)}`;
export const shiftMonth = ({ y, m }: Month, n: number): Month => {
  const i = y * 12 + (m - 1) + n;
  return { y: Math.floor(i / 12), m: (i % 12) + 1 };
};

// "2026-11" -> that month; anything else -> the current campus month.
export function parseMonth(s: string | undefined): Month {
  const r = /^(\d{4})-(\d{2})$/.exec(s ?? "");
  if (r && +r[2] >= 1 && +r[2] <= 12) return { y: +r[1], m: +r[2] };
  const [y, m] = dayKey(new Date()).split("-").map(Number);
  return { y, m };
}

export const monthLabel = ({ y, m }: Month) =>
  new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

export const dayLabel = (key: string) => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
};

export type GridDay = { key: string; day: number; weekday: number; inMonth: boolean };

// Whole weeks (Sunday first) covering the month. Plain calendar math in UTC;
// only the database queries need campus-time instants.
export function monthGrid({ y, m }: Month): GridDay[] {
  const first = new Date(Date.UTC(y, m - 1, 1));
  const last = new Date(Date.UTC(y, m, 0));
  const start = Date.UTC(y, m - 1, 1 - first.getUTCDay());
  const count = first.getUTCDay() + last.getUTCDate() + (6 - last.getUTCDay());
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(start + i * 86_400_000);
    return {
      key: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`,
      day: d.getUTCDate(), weekday: d.getUTCDay(), inMonth: d.getUTCMonth() === m - 1,
    };
  });
}

export type DayCounts = { pickups: number; problems: number; tasks: number; openTasks: number; invoices: number; invoiced: number };

// Activity per campus day in [firstKey, lastKey].
export async function calendarCounts(firstKey: string, lastKey: string) {
  const range = { gte: parseDay(firstKey)!, lt: addDays(parseDay(lastKey)!, 1) };
  const [pickups, tasks, invoices] = await Promise.all([
    db.pickupRecord.findMany({ where: { collectionDate: range } }),
    db.task.findMany({ where: { dueDate: range }, select: { dueDate: true, done: true } }),
    db.invoice.findMany({ where: { invoiceDate: range }, select: { invoiceDate: true, amountUsd: true } }),
  ]);
  const out = new Map<string, DayCounts>();
  const at = (d: Date) => {
    const k = dayKey(d);
    if (!out.has(k)) out.set(k, { pickups: 0, problems: 0, tasks: 0, openTasks: 0, invoices: 0, invoiced: 0 });
    return out.get(k)!;
  };
  pickups.forEach(r => { const c = at(r.collectionDate); c.pickups++; if (needsAttention(r)) c.problems++; });
  tasks.forEach(t => { const c = at(t.dueDate!); c.tasks++; if (!t.done) c.openTasks++; });
  invoices.forEach(i => { const c = at(i.invoiceDate); c.invoices++; c.invoiced += i.amountUsd; });
  return out;
}

export async function dayDetails(key: string) {
  const start = parseDay(key)!;
  const range = { gte: start, lt: addDays(start, 1) };
  const [pickups, tasks, invoices] = await Promise.all([
    db.pickupRecord.findMany({ where: { collectionDate: range }, orderBy: { collectionDate: "asc" } }),
    db.task.findMany({ where: { dueDate: range }, include: taskInclude, orderBy: [{ done: "asc" }, { id: "asc" }] }),
    db.invoice.findMany({ where: { invoiceDate: range }, orderBy: { id: "asc" } }),
  ]);
  return { pickups, problems: pickups.filter(needsAttention), tasks, invoices };
}
