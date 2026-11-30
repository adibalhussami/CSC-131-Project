"use client";

import { useEffect, useRef, useState } from "react";
import Chart, { type ChartConfiguration, type ChartType, type Scale, type TooltipItem } from "chart.js/auto";

// Colors are written as CSS variables; ChartCanvas swaps in the current
// theme's values when it draws (canvas can't read CSS itself).
const statusColors: Record<string, string> = { GREEN: "var(--green)", YELLOW: "var(--yellow)", RED: "var(--red)" };
const accent = "var(--accent)";
const gridColor = "var(--chart-grid)";
const tickColor = "var(--muted)";
const legend = {
  position: "bottom" as const,
  labels: { color: tickColor, usePointStyle: true, pointStyle: "circle", boxWidth: 8, boxHeight: 8, padding: 14 },
};
const tooltipStyle = {
  backgroundColor: "var(--card)", titleColor: "var(--text)", bodyColor: "var(--text)", borderColor: "var(--border-strong)",
  borderWidth: 1, padding: 10, cornerRadius: 8, boxPadding: 4, usePointStyle: true, displayColors: true,
};
const valueGrid = { color: gridColor, drawTicks: false };
const noBorder = { display: false };
const roundedBar = { borderRadius: 6, borderSkipped: false, maxBarThickness: 26 };

const STATUS_LABEL: Record<string, string> = { GREEN: "Under 50% full", YELLOW: "50–79% full", RED: "80% or fuller" };
const STREAM_LABEL: Record<string, string> = { LANDFILL: "Landfill", RECYCLING: "Recycling", ORGANICS: "Organics" };

type Series = Record<string, number>;
type Format = "pct" | "count" | "usd";
// Formatting that needs functions (ticks, tooltips), which can't go through
// the JSON config; ChartCanvas attaches it after parsing.
type Decor = { value?: Format; unit?: string; dates?: boolean; share?: boolean };
type Obj = Record<string, unknown>;

const usdTick = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 });
const usdExact = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

function formatValue(f: Format | undefined, n: number, precise: boolean, unit?: string) {
  if (f === "pct") return `${precise ? Math.round(n * 10) / 10 : Math.round(n)}%`;
  if (f === "usd") return precise ? usdExact.format(n) : usdTick.format(n);
  const s = n.toLocaleString("en-US", { maximumFractionDigits: 1 });
  return precise && unit ? `${s} ${n === 1 ? unit.replace(/s$/, "") : unit}` : s;
}

// "2026-11-28" -> "Nov 28" / "Sat, Nov 28"
const keyDate = (key: string) => new Date(`${key}T12:00:00Z`);
const dayLabel = (key: string) => {
  const d = keyDate(key);
  return isNaN(d.getTime()) ? key : d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
};
const longDayLabel = (key: string) => {
  const d = keyDate(key);
  return isNaN(d.getTime()) ? key : d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
};
const truncate = (s: string, n = 24) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

const statusOfPct = (n: number) => (n >= 80 ? "RED" : n >= 50 ? "YELLOW" : "GREEN");

function resolveColors(value: unknown, css: CSSStyleDeclaration): unknown {
  if (typeof value === "string") return value.replace(/var\((--[\w-]+)\)/g, (_, name) => css.getPropertyValue(name).trim() || "#999");
  if (Array.isArray(value)) return value.map(v => resolveColors(v, css));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, resolveColors(v, css)]));
  return value;
}

const child = (o: Obj, k: string) => (o[k] ??= {}) as Obj;

function decorate(cfg: ChartConfiguration, d: Decor) {
  const opts = (cfg.options ??= {}) as Obj;
  const horizontal = opts.indexAxis === "y";
  const valueAxis = horizontal ? "x" : "y";
  const catAxis = horizontal ? "y" : "x";
  const scales = opts.scales as Obj | undefined;
  const fmt = (n: number, precise: boolean) => formatValue(d.value, n, precise, d.unit);

  if (scales?.[valueAxis]) child(scales[valueAxis] as Obj, "ticks").callback = (v: number | string) => fmt(Number(v), false);
  if (scales?.[catAxis]) {
    child(scales[catAxis] as Obj, "ticks").callback = function (this: Scale, v: number | string) {
      const label = this.getLabelForValue(Number(v));
      return d.dates ? dayLabel(label) : truncate(label);
    };
  }

  const tooltip = child(child(opts, "plugins"), "tooltip");
  if (tooltip.enabled === false) return;
  tooltip.callbacks = {
    title: (items: TooltipItem<ChartType>[]) => (items[0] ? (d.dates ? longDayLabel(items[0].label) : items[0].label) : ""),
    label: (ctx: TooltipItem<ChartType>) => {
      const parsed = ctx.parsed as number | Obj | null;
      const raw = typeof parsed === "number" ? parsed : (parsed?.[valueAxis] as number | null | undefined);
      if (raw == null) return "";
      if (d.share) {
        const total = (ctx.dataset.data as number[]).reduce((a, b) => a + (b ?? 0), 0);
        return ` ${fmt(raw, true)} · ${total ? Math.round((raw / total) * 100) : 0}% of total`;
      }
      return ` ${ctx.dataset.label ? `${ctx.dataset.label}: ` : ""}${fmt(raw, true)}`;
    },
  };
}

// Bumps whenever the theme picker changes <html data-theme>.
function useThemeVersion() {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const bump = () => setVersion(v => v + 1);
    const mo = new MutationObserver(bump);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => mo.disconnect();
  }, []);
  return version;
}

function ChartCanvas({ config, decor = {}, className = "chart-body" }: { config: ChartConfiguration; decor?: Decor; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const json = JSON.stringify({ config, decor });
  const themeVersion = useThemeVersion();
  useEffect(() => {
    const css = getComputedStyle(document.documentElement);
    Chart.defaults.color = css.getPropertyValue("--muted").trim() || Chart.defaults.color;
    Chart.defaults.borderColor = css.getPropertyValue("--chart-grid").trim() || Chart.defaults.borderColor;
    Chart.defaults.font.family = getComputedStyle(document.body).fontFamily || Chart.defaults.font.family;
    const parsed = JSON.parse(json) as { config: ChartConfiguration; decor: Decor };
    const plugins = child(child(parsed.config as unknown as Obj, "options"), "plugins");
    const tooltip = child(plugins, "tooltip");
    if (tooltip.enabled !== false) plugins.tooltip = { ...tooltipStyle, ...tooltip };
    const cfg = resolveColors(parsed.config, css) as ChartConfiguration;
    decorate(cfg, parsed.decor);
    const chart = new Chart(ref.current!, cfg);
    return () => chart.destroy();
  }, [json, themeVersion]);
  return <div className={className}><canvas ref={ref} /></div>;
}

function Empty({ text = "No data for this period." }: { text?: string }) {
  return <p className="empty-state">{text}</p>;
}

const hasData = (data: Series) => Object.values(data).some(v => v > 0);

export function StatusChart({ data }: { data: Series }) {
  if (!hasData(data)) return <Empty />;
  const config: ChartConfiguration<"doughnut"> = {
    type: "doughnut",
    data: {
      labels: Object.keys(data).map(k => STATUS_LABEL[k] ?? k),
      datasets: [{ data: Object.values(data), backgroundColor: Object.keys(data).map(k => statusColors[k] || "#999"), borderColor: "var(--card)", borderWidth: 3, hoverOffset: 6 }],
    },
    options: { responsive: true, maintainAspectRatio: false, cutout: "64%", plugins: { legend } },
  };
  return <ChartCanvas decor={{ value: "count", unit: "pickups", share: true }} config={config as ChartConfiguration} />;
}

const DAY_MS = 86_400_000;

// Every calendar day between the first and last key, so the x-axis is evenly
// spaced; days with no pickups are null (a gap, not a zero).
function fillDays(data: Series): [string, number | null][] {
  const keys = Object.keys(data).sort();
  if (keys.length < 2) return keys.map(k => [k, data[k]]);
  const out: [string, number | null][] = [];
  const end = Date.parse(`${keys[keys.length - 1]}T00:00:00Z`);
  for (let t = Date.parse(`${keys[0]}T00:00:00Z`); t <= end; t += DAY_MS) {
    const k = new Date(t).toISOString().slice(0, 10);
    out.push([k, data[k] ?? null]);
  }
  return out;
}

// Trailing 7-day mean of the days that have values.
function movingAverage(values: (number | null)[], window = 7) {
  return values.map((_, i) => {
    const xs = values.slice(Math.max(0, i - window + 1), i + 1).filter((v): v is number => v != null);
    return xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null;
  });
}

export function TrendChart({ data }: { data: Series }) {
  const days = fillDays(data);
  if (!days.length) return <Empty />;
  const values = days.map(([, v]) => v);
  const showAverage = days.length >= 7;
  const dense = days.length > 20;
  return <ChartCanvas decor={{ value: "pct", dates: true }} config={{
    type: "line",
    data: {
      labels: days.map(([k]) => k),
      datasets: [
        {
          label: "Daily average", data: values, borderColor: showAverage ? "var(--accent-muted)" : accent, backgroundColor: "var(--accent-soft)",
          borderWidth: showAverage ? 1.5 : 2.5, tension: 0.3, fill: true, spanGaps: true,
          pointRadius: dense ? 0 : 3, pointHoverRadius: 5, pointBackgroundColor: accent, pointBorderWidth: 0,
        },
        ...(showAverage ? [{
          label: "7-day average", data: movingAverage(values), borderColor: accent, backgroundColor: accent,
          borderWidth: 2.5, tension: 0.35, fill: false, spanGaps: true, pointRadius: 0, pointHoverRadius: 5,
        }] : []),
      ],
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      scales: {
        y: { min: 0, max: 100, ticks: { color: tickColor, stepSize: 25, padding: 8 }, grid: valueGrid, border: noBorder },
        x: { ticks: { color: tickColor, maxTicksLimit: 8, maxRotation: 0, autoSkipPadding: 12 }, grid: { display: false }, border: noBorder },
      },
      plugins: { legend: { ...legend, display: showAverage } },
    },
  }} />;
}

// Bars are colored by status so the fullest buildings stand out.
export function BuildingChart({ data }: { data: Series }) {
  if (!Object.keys(data).length) return <Empty />;
  return <ChartCanvas decor={{ value: "pct" }} config={{
    type: "bar",
    data: {
      labels: Object.keys(data),
      datasets: [{ label: "Average fullness", data: Object.values(data), backgroundColor: Object.values(data).map(v => statusColors[statusOfPct(v)]), ...roundedBar, maxBarThickness: 22 }],
    },
    options: {
      indexAxis: "y", responsive: true, maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      scales: {
        x: { min: 0, max: 100, ticks: { color: tickColor, stepSize: 25 }, grid: valueGrid, border: noBorder },
        y: { ticks: { color: tickColor, autoSkip: false }, grid: { display: false }, border: noBorder },
      },
      plugins: { legend: { display: false } },
    },
  }} />;
}

export function CostComparisonChart({ scheduled, actual }: { scheduled: Series; actual: Series }) {
  const keys = [...new Set([...Object.keys(scheduled), ...Object.keys(actual)])];
  if (!keys.some(k => scheduled[k] || actual[k])) return <Empty />;
  return <ChartCanvas decor={{ value: "usd" }} config={{
    type: "bar",
    data: {
      labels: keys.map(k => STREAM_LABEL[k] ?? k),
      datasets: [
        { label: "Scheduled", data: keys.map(l => scheduled[l] ?? 0), backgroundColor: "var(--accent-muted)", ...roundedBar },
        { label: "Actual (est.)", data: keys.map(l => actual[l] ?? 0), backgroundColor: accent, ...roundedBar },
      ],
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      scales: {
        y: { beginAtZero: true, ticks: { color: tickColor, maxTicksLimit: 6 }, grid: valueGrid, border: noBorder },
        x: { ticks: { color: tickColor }, grid: { display: false }, border: noBorder },
      },
      plugins: { legend },
    },
  }} />;
}

// Simple vertical count bars (e.g. pickups per weekday); the busiest bar is
// drawn in the accent color so the peak reads at a glance.
export function CountBarChart({ data, unit = "pickups" }: { data: Series; unit?: string }) {
  if (!hasData(data)) return <Empty />;
  const values = Object.values(data);
  const max = Math.max(...values);
  return <ChartCanvas decor={{ value: "count", unit }} config={{
    type: "bar",
    data: {
      labels: Object.keys(data),
      datasets: [{ label: unit[0].toUpperCase() + unit.slice(1), data: values, backgroundColor: values.map(v => (v === max ? accent : "var(--accent-muted)")), ...roundedBar, maxBarThickness: 40 }],
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      scales: {
        y: { beginAtZero: true, ticks: { color: tickColor, precision: 0, maxTicksLimit: 5 }, grid: valueGrid, border: noBorder },
        x: { ticks: { color: tickColor }, grid: { display: false }, border: noBorder },
      },
      plugins: { legend: { display: false } },
    },
  }} />;
}

export function Sparkline({ data }: { data: Series }) {
  return <ChartCanvas className="spark-body" config={{
    type: "line",
    data: { labels: Object.keys(data), datasets: [{ data: Object.values(data), borderColor: accent, backgroundColor: "transparent", tension: 0.35, pointRadius: 0, borderWidth: 2 }] },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false }, tooltip: { enabled: false } },
      scales: { x: { display: false }, y: { display: false, beginAtZero: true } },
    },
  }} />;
}
