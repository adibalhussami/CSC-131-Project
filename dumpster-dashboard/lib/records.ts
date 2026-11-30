import { ContaminationLevel, WasteStream, type PickupRecord, type Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { addDays, parseDay } from "@/lib/time";

export const WASTE_STREAMS = Object.values(WasteStream);
export const CONTAMINATION_LEVELS = Object.values(ContaminationLevel);

export const STREAM_LABEL: Record<string, string> = { LANDFILL: "Landfill", RECYCLING: "Recycling", ORGANICS: "Organics" };
export const CONTAMINATION_LABEL: Record<string, string> = { NONE: "None", A_LITTLE: "Some contamination", A_LOT: "Heavy contamination" };

export type FullnessStatus = "GREEN" | "YELLOW" | "RED";
export function statusOf(fullnessPercent: number): FullnessStatus {
  if (fullnessPercent >= 80) return "RED";
  if (fullnessPercent >= 50) return "YELLOW";
  return "GREEN";
}

export const needsAttention = (r: PickupRecord) =>
  statusOf(r.fullnessPercent) === "RED" || r.overflow || r.contamination !== "NONE";

export type Filter = { building?: string; driverName?: string; wasteStream?: WasteStream; from?: string; to?: string };
export type SearchParams = Record<string, string | string[] | undefined>;

export function parseFilter(sp: SearchParams): Filter {
  const get = (k: string) => { const v = sp[k]; const s = (Array.isArray(v) ? v[0] : v)?.trim(); return s || undefined; };
  const stream = get("wasteStream");
  return {
    building: get("building"),
    driverName: get("driverName"),
    wasteStream: WASTE_STREAMS.includes(stream as WasteStream) ? (stream as WasteStream) : undefined,
    from: parseDay(get("from")) ? get("from") : undefined,
    to: parseDay(get("to")) ? get("to") : undefined,
  };
}

export function filterQuery(f: Filter) {
  const p = new URLSearchParams();
  Object.entries(f).forEach(([k, v]) => v && p.set(k, v));
  const s = p.toString();
  return s ? `?${s}` : "";
}

function whereFor(f: Filter): Prisma.PickupRecordWhereInput {
  const from = parseDay(f.from);
  const to = parseDay(f.to);
  return {
    building: f.building,
    driverName: f.driverName,
    wasteStream: f.wasteStream,
    collectionDate: { gte: from ?? undefined, lt: to ? addDays(to, 1) : undefined },
  };
}

export function searchRecords(f: Filter) {
  return db.pickupRecord.findMany({ where: whereFor(f), orderBy: { collectionDate: "desc" } });
}

// --- Pickup Records table: quick search, sorting and pagination ---
// searchRecords above stays unpaginated because the dashboard, cost, map and
// API compute their metrics over every matching record.

export const PAGE_SIZES = [25, 50, 100];
export const SORT_KEYS = ["date", "building", "driver", "stream", "fullness"] as const;
export type SortKey = (typeof SORT_KEYS)[number];
export type SortDir = "asc" | "desc";
export type TableQuery = { q?: string; sort: SortKey; dir: SortDir; page: number; pageSize: number };

export const DEFAULT_SORT: SortKey = "date";
// Newest first for dates, worst first for fullness, A-Z for text columns.
export const defaultDir = (s: SortKey): SortDir => (s === "date" || s === "fullness" ? "desc" : "asc");

export function parseTableQuery(sp: SearchParams): TableQuery {
  const get = (k: string) => { const v = sp[k]; return (Array.isArray(v) ? v[0] : v)?.trim() || undefined; };
  const sort = SORT_KEYS.includes(get("sort") as SortKey) ? (get("sort") as SortKey) : DEFAULT_SORT;
  const dir = get("dir") === "asc" || get("dir") === "desc" ? (get("dir") as SortDir) : defaultDir(sort);
  const pageSize = Number(get("pageSize"));
  const page = Number(get("page"));
  return {
    q: get("q")?.slice(0, 100),
    sort,
    dir,
    page: Number.isInteger(page) && page > 0 ? page : 1,
    pageSize: PAGE_SIZES.includes(pageSize) ? pageSize : PAGE_SIZES[0],
  };
}

// Filters plus table state as a query string; defaults are left out so URLs stay short.
export function tableQuery(f: Filter, t: Partial<TableQuery>) {
  const p = new URLSearchParams(filterQuery(f));
  if (t.q) p.set("q", t.q);
  const sort = t.sort ?? DEFAULT_SORT;
  if (sort !== DEFAULT_SORT) p.set("sort", sort);
  if (t.dir && t.dir !== defaultDir(sort)) p.set("dir", t.dir);
  if (t.pageSize && t.pageSize !== PAGE_SIZES[0]) p.set("pageSize", String(t.pageSize));
  if (t.page && t.page > 1) p.set("page", String(t.page));
  const s = p.toString();
  return s ? `?${s}` : "";
}

function quickSearchWhere(q: string | undefined): Prisma.PickupRecordWhereInput {
  if (!q) return {};
  const has = { contains: q, mode: "insensitive" as const };
  const streams = WASTE_STREAMS.filter(s => s.toLowerCase().startsWith(q.toLowerCase()));
  return {
    OR: [
      { building: has }, { location: has }, { binId: has }, { driverName: has }, { comments: has },
      ...(streams.length ? [{ wasteStream: { in: streams } }] : []),
    ],
  };
}

function orderFor(sort: SortKey, dir: SortDir): Prisma.PickupRecordOrderByWithRelationInput[] {
  const primary: Record<SortKey, Prisma.PickupRecordOrderByWithRelationInput[]> = {
    date: [{ collectionDate: dir }],
    building: [{ building: dir }, { location: dir }],
    driver: [{ driverName: dir }],
    stream: [{ wasteStream: dir }],
    fullness: [{ fullnessPercent: dir }],
  };
  // Ties fall back to newest first, then id, so pages never shuffle rows.
  return [...primary[sort], ...(sort === "date" ? [] : [{ collectionDate: "desc" as const }]), { id: dir }];
}

const tableWhere = (f: Filter, q?: string): Prisma.PickupRecordWhereInput => ({ AND: [whereFor(f), quickSearchWhere(q)] });

// Every matching record in table order (CSV export).
export function searchRecordsSorted(f: Filter, t: Pick<TableQuery, "q" | "sort" | "dir">) {
  return db.pickupRecord.findMany({ where: tableWhere(f, t.q), orderBy: orderFor(t.sort, t.dir) });
}

export function countRecords(f: Filter, q?: string) {
  return db.pickupRecord.count({ where: tableWhere(f, q) });
}

// One page of the table. A page past the end shows the last page instead.
export async function searchRecordsPage(f: Filter, t: TableQuery) {
  const where = tableWhere(f, t.q);
  const total = await db.pickupRecord.count({ where });
  const pageCount = Math.max(1, Math.ceil(total / t.pageSize));
  const page = Math.min(t.page, pageCount);
  const records = await db.pickupRecord.findMany({
    where, orderBy: orderFor(t.sort, t.dir), skip: (page - 1) * t.pageSize, take: t.pageSize,
  });
  return { records, total, page, pageCount };
}

// Active driver accounts, plus names on older/imported records that aren't
// linked to an account yet (Settings > Drivers > Link drivers to records).
export async function distinctDrivers() {
  const [accounts, unlinked] = await Promise.all([
    db.user.findMany({ where: { role: "DRIVER", active: true }, select: { displayName: true, username: true } }),
    db.pickupRecord.findMany({ where: { driverId: null }, distinct: ["driverName"], select: { driverName: true } }),
  ]);
  const names = [...accounts.map(a => a.displayName ?? a.username), ...unlinked.map(r => r.driverName)];
  return [...new Set(names)].sort((a, b) => a.localeCompare(b));
}

export const CONTAINER_SIZES = [
  "1YD", "2YD", "3YD", "4YD", "5YD", "6YD", "8YD", "10YD", "15YD", "20YD", "25YD", "30YD", "40YD",
  "60GAL", "90GAL", "96GAL", "5x4YD", "2x3YD", "64GAL / 6YD", "6YD / 25YD / 30YD",
];
