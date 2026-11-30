import type { PickupRecord } from "@prisma/client";
import { needsAttention, statusOf, WASTE_STREAMS, type Filter, type FullnessStatus } from "@/lib/records";
import { addDays, dayKey, parseDay, TZ } from "@/lib/time";

const TOP_PROBLEM_BUILDINGS_LIMIT = 10;
const NEEDS_ATTENTION_LIMIT = 10;
const DAY_MS = 86_400_000;

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const round1 = (n: number) => Math.round(n * 10) / 10;

function groupBy<T>(xs: T[], key: (x: T) => string) {
  const m = new Map<string, T[]>();
  xs.forEach(x => { const k = key(x); m.set(k, [...(m.get(k) ?? []), x]); });
  return m;
}

// Worst first: overflowing, then fullest, then most contaminated.
const CONTAMINATION_RANK = { NONE: 0, A_LITTLE: 1, A_LOT: 2 } as const;
const severity = (r: PickupRecord) => (r.overflow ? 1000 : 0) + r.fullnessPercent * 3 + CONTAMINATION_RANK[r.contamination];

export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
const weekdayFmt = new Intl.DateTimeFormat("en-US", { timeZone: TZ, weekday: "short" });
const hourFmt = new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", hourCycle: "h23" });

// Same metrics as the Spring DashboardMetricsService. Expects records newest first.
export function computeMetrics(records: PickupRecord[]) {
  const pct = (r: PickupRecord) => r.fullnessPercent;
  const sortedEntries = <T,>(m: Map<string, T>) => [...m.entries()].sort(([a], [b]) => a.localeCompare(b));

  const statusDistribution: Partial<Record<FullnessStatus, number>> = {};
  (["GREEN", "YELLOW", "RED"] as const).forEach(s => {
    const n = records.filter(r => statusOf(r.fullnessPercent) === s).length;
    if (n) statusDistribution[s] = n;
  });

  const byDay = groupBy(records, r => dayKey(r.collectionDate));
  const problems = records.filter(needsAttention);
  const averageFullnessByBuilding = Object.fromEntries(
    sortedEntries(groupBy(records, r => r.building)).map(([k, v]) => [k, round1(avg(v.map(pct)))]),
  );

  // A bin "needs attention" if its most recent pickup in range was flagged;
  // an older flag that's since been fixed doesn't count.
  const latestPerBin = [...groupBy(records, r => `${r.location}|${r.wasteStream}`).values()].map(v => v[0]);
  const binsNeedingAttention = latestPerBin.filter(needsAttention).sort((a, b) => severity(b) - severity(a));

  const byStream = groupBy(records, r => r.wasteStream);
  const streams = WASTE_STREAMS.map(stream => {
    const rs = byStream.get(stream) ?? [];
    return {
      stream,
      pickups: rs.length,
      share: records.length ? rs.length / records.length : 0,
      averageFullness: round1(avg(rs.map(pct))),
      problems: rs.filter(needsAttention).length,
    };
  });

  const pickupsByWeekday: Record<string, number> = Object.fromEntries(WEEKDAYS.map(d => [d, 0]));
  const pickupsByHour = new Array<number>(24).fill(0);
  for (const r of records) {
    const wd = weekdayFmt.format(r.collectionDate);
    if (wd in pickupsByWeekday) pickupsByWeekday[wd]++;
    pickupsByHour[+hourFmt.format(r.collectionDate) % 24]++;
  }
  const peak = (xs: number[]) => (records.length ? xs.indexOf(Math.max(...xs)) : -1);
  const busiestWeekday = peak(Object.values(pickupsByWeekday));
  const busiestHour = peak(pickupsByHour);

  return {
    totalPickups: records.length,
    averageFullness: avg(records.map(pct)),
    redCount: records.filter(r => statusOf(r.fullnessPercent) === "RED").length,
    contaminationCount: records.filter(r => r.contamination !== "NONE").length,
    overflowCount: records.filter(r => r.overflow).length,
    statusDistribution,
    averageFullnessByBuilding,
    fullestBuildings: Object.entries(averageFullnessByBuilding).sort(([, a], [, b]) => b - a),
    fullnessTrend: Object.fromEntries(sortedEntries(byDay).map(([k, v]) => [k, round1(avg(v.map(pct)))])),
    pickupCountTrend: Object.fromEntries(sortedEntries(byDay).map(([k, v]) => [k, v.length])),
    topProblemBuildings: [...groupBy(problems, r => r.building).entries()]
      .map(([building, v]) => ({ building, problemCount: v.length }))
      .sort((a, b) => b.problemCount - a.problemCount)
      .slice(0, TOP_PROBLEM_BUILDINGS_LIMIT),
    needsAttention: problems.slice(0, NEEDS_ATTENTION_LIMIT),
    binsNeedingAttention,
    binCount: latestPerBin.length,
    streams,
    pickupsByWeekday,
    pickupsByHour,
    busiestWeekday: busiestWeekday >= 0 ? WEEKDAYS[busiestWeekday] : null,
    busiestHour: busiestHour >= 0 ? busiestHour : null,
  };
}

// --- Period-over-period comparison ---

export type Delta = {
  dir: "up" | "down" | "flat";
  tone: "good" | "bad" | "neutral";
  text: string; // "12%", "4 pts", "+3"
};

// `better` says which direction is good news (fewer overflows: "down").
// "pct" compares relative change; "pts" is the plain difference, for values
// that are already percentages. A zero baseline falls back to the raw change.
export function periodDelta(cur: number, prev: number, better: "up" | "down" | "none", unit: "pct" | "pts" = "pct"): Delta {
  const diff = cur - prev;
  const change = unit === "pts" ? diff : prev === 0 ? diff : (diff / Math.abs(prev)) * 100;
  const flat = unit === "pts" || prev !== 0 ? Math.abs(change) < 0.5 : diff === 0;
  if (flat) return { dir: "flat", tone: "neutral", text: "No change" };
  const dir = diff > 0 ? "up" : "down";
  const tone = better === "none" ? "neutral" : dir === better ? "good" : "bad";
  const mag = Math.abs(change);
  const text = unit === "pts" ? `${Math.round(mag)} pt${Math.round(mag) === 1 ? "" : "s"}`
    : prev === 0 ? `+${mag.toLocaleString("en-US", { maximumFractionDigits: 2 })} (new)`
      : `${mag >= 10 ? Math.round(mag).toLocaleString("en-US") : mag.toFixed(1)}%`;
  return { dir, tone, text };
}

// KPI deltas for the dashboard; null when the previous period has no pickups
// (nothing meaningful to compare against).
export function computeDeltas(current: PickupRecord[], previous: PickupRecord[]) {
  if (!previous.length) return null;
  const count = (rs: PickupRecord[], f: (r: PickupRecord) => boolean) => rs.filter(f).length;
  const overflow = (r: PickupRecord) => r.overflow;
  const contaminated = (r: PickupRecord) => r.contamination !== "NONE";
  return {
    pickups: periodDelta(current.length, previous.length, "none"),
    averageFullness: current.length
      ? periodDelta(avg(current.map(r => r.fullnessPercent)), avg(previous.map(r => r.fullnessPercent)), "down", "pts")
      : null,
    overflow: periodDelta(count(current, overflow), count(previous, overflow), "down"),
    contamination: periodDelta(count(current, contaminated), count(previous, contaminated), "down"),
  };
}

// --- Date ranges ---

const shiftDay = (key: string, n: number) => dayKey(addDays(parseDay(key)!, n));
const daysBetween = (a: string, b: string) => Math.round((parseDay(b)!.getTime() - parseDay(a)!.getTime()) / DAY_MS);

export type DatePreset = { id: string; label: string; long: string; from?: string; to?: string };

export function datePresets(today = dayKey(new Date())): DatePreset[] {
  const monthStart = `${today.slice(0, 7)}-01`;
  const lastMonthEnd = shiftDay(monthStart, -1);
  return [
    { id: "today", label: "Today", long: "Today", from: today, to: today },
    { id: "7d", label: "Last 7 days", long: "Last 7 days", from: shiftDay(today, -6), to: today },
    { id: "30d", label: "Last 30 days", long: "Last 30 days", from: shiftDay(today, -29), to: today },
    { id: "90d", label: "Last 90 days", long: "Last 90 days", from: shiftDay(today, -89), to: today },
    { id: "month", label: "This month", long: "This month", from: monthStart, to: today },
    { id: "lastMonth", label: "Last month", long: "Last month", from: `${lastMonthEnd.slice(0, 7)}-01`, to: lastMonthEnd },
    { id: "ytd", label: "This year", long: "This year", from: `${today.slice(0, 4)}-01-01`, to: today },
    { id: "all", label: "All time", long: "All time" },
  ];
}

const rangeDay = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" });
const rangeDayYear = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" });
const keyDate = (key: string) => new Date(`${key}T12:00:00Z`);

// "Last 30 days", "Nov 1 – Nov 29, 2026", "Since Oct 3, 2026" or "All time".
export function describeRange(f: Pick<Filter, "from" | "to">, today = dayKey(new Date())) {
  const preset = datePresets(today).find(p => p.from === f.from && p.to === f.to);
  return preset ? preset.long : rangeDates(f);
}

// The dates themselves, ignoring presets: "Oct 31 – Nov 29, 2026".
export function rangeDates(f: Pick<Filter, "from" | "to">) {
  if (f.from && f.to) {
    if (f.from === f.to) return rangeDayYear.format(keyDate(f.from));
    const sameYear = f.from.slice(0, 4) === f.to.slice(0, 4);
    return `${(sameYear ? rangeDay : rangeDayYear).format(keyDate(f.from))} – ${rangeDayYear.format(keyDate(f.to))}`;
  }
  if (f.from) return `Since ${rangeDayYear.format(keyDate(f.from))}`;
  return `Through ${rangeDayYear.format(keyDate(f.to!))}`;
}

export type Period = {
  filter: Filter; // the page filter with the effective date range filled in
  label: string;
  days: number | null; // null when the range is open-ended
  isDefault: boolean;
  previous: Filter | null; // same filters, the equal-length window just before
  prevLabel: string | null; // "prev. 30 days"
};

// Pages that compare periods default to the last `defaultDays` days when no
// range is set; `allTime` (the ?range=all param) opts out of that default.
export function resolvePeriod(filter: Filter, allTime: boolean, defaultDays = 30): Period {
  const today = dayKey(new Date());
  const isDefault = !filter.from && !filter.to && !allTime && defaultDays > 0;
  const f: Filter = isDefault ? { ...filter, from: shiftDay(today, -(defaultDays - 1)), to: today } : filter;
  const label = f.from || f.to ? describeRange(f, today) : "All time";
  if (!f.from) return { filter: f, label, days: null, isDefault, previous: null, prevLabel: null };

  const end = f.to ?? today;
  const days = daysBetween(f.from, end) + 1;
  if (days < 1) return { filter: f, label, days: null, isDefault, previous: null, prevLabel: null };
  return {
    filter: f, label, days, isDefault,
    previous: { ...f, from: shiftDay(f.from, -days), to: shiftDay(f.from, -1) },
    prevLabel: days === 1 ? "prev. day" : `prev. ${days.toLocaleString("en-US")} days`,
  };
}
