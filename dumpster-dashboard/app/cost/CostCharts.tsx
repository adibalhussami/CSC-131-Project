"use client";

import { useEffect, useRef, useState } from "react";
import Chart, { type ChartConfiguration, type ChartType, type Scale, type TooltipItem } from "chart.js/auto";

type Colors = { accent: string; accentMuted: string; muted: string; text: string; card: string; border: string; borderStrong: string; yellow: string; green: string };

// Colors come from the page's CSS variables, and charts redraw when the theme
// changes (an attribute on <html> or the OS light/dark setting).
function useThemeColors(): Colors | null {
  const [colors, setColors] = useState<Colors | null>(null);
  useEffect(() => {
    const read = () => {
      const s = getComputedStyle(document.documentElement);
      const v = (n: string, fallback = "gray") => s.getPropertyValue(n).trim() || fallback;
      setColors({
        accent: v("--accent"), accentMuted: v("--accent-muted", v("--accent")), muted: v("--muted"), text: v("--text"), card: v("--card"),
        border: v("--chart-grid", v("--border")), borderStrong: v("--border-strong", v("--border")), yellow: v("--yellow"), green: v("--green"),
      });
    };
    read();
    const obs = new MutationObserver(read);
    obs.observe(document.documentElement, { attributes: true });
    const mq = matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", read);
    return () => { obs.disconnect(); mq.removeEventListener("change", read); };
  }, []);
  return colors;
}

const usdTick = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 });
const usdExact = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const truncate = (s: string, n = 26) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
type Obj = Record<string, unknown>;

// Dollar ticks and tooltips; functions can't survive the JSON round trip, so
// they're attached after parsing.
function withCurrency(cfg: ChartConfiguration) {
  const opts = (cfg.options ?? {}) as Obj;
  const horizontal = opts.indexAxis === "y";
  const scales = (opts.scales ?? {}) as Record<string, { ticks?: Obj }>;
  const value = scales[horizontal ? "x" : "y"];
  const cat = scales[horizontal ? "y" : "x"];
  if (value) value.ticks = { ...value.ticks, callback: (v: number | string) => usdTick.format(Number(v)) };
  if (cat) cat.ticks = { ...cat.ticks, callback: function (this: Scale, v: number | string) { return truncate(this.getLabelForValue(Number(v))); } };
  const plugins = (opts.plugins ??= {}) as Obj;
  plugins.tooltip = {
    ...(plugins.tooltip as Obj),
    callbacks: {
      label: (ctx: TooltipItem<ChartType>) => {
        const raw = (ctx.parsed as unknown as Obj)[horizontal ? "x" : "y"] as number;
        return ` ${ctx.dataset.label}: ${usdExact.format(raw ?? 0)}`;
      },
    },
  };
  return cfg;
}

function CostCanvas({ build, height }: { build: (c: Colors) => ChartConfiguration; height?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const colors = useThemeColors();
  const json = colors ? JSON.stringify(build(colors)) : "";
  useEffect(() => {
    if (!json) return;
    const chart = new Chart(ref.current!, withCurrency(JSON.parse(json)));
    return () => chart.destroy();
  }, [json]);
  return <div className="chart-body" style={height ? { height } : undefined}><canvas ref={ref} /></div>;
}

const axes = (c: Colors, horizontal: boolean) => {
  const value = { beginAtZero: true, ticks: { color: c.muted, maxTicksLimit: 6 }, grid: { color: c.border, drawTicks: false }, border: { display: false } };
  const cat = { ticks: { color: c.muted, autoSkip: false }, grid: { display: false }, border: { display: false } };
  return horizontal ? { x: value, y: cat } : { x: cat, y: value };
};

const plugins = (c: Colors) => ({
  legend: { position: "bottom", labels: { color: c.muted, usePointStyle: true, pointStyle: "circle", boxWidth: 8, boxHeight: 8, padding: 14 } },
  tooltip: {
    backgroundColor: c.card, titleColor: c.text, bodyColor: c.text, borderColor: c.borderStrong, borderWidth: 1,
    padding: 10, cornerRadius: 8, boxPadding: 4, usePointStyle: true,
  },
});

const bar = { borderRadius: 5, borderSkipped: false, maxBarThickness: 26 };

export type BuildingCostBar = { building: string; actual: number; scheduled: number; invoiced?: number };

// Ranked horizontal bars: estimated actual cost, with scheduled (and invoiced,
// when any invoices exist) alongside. The highlighted building's bar stands out.
export function BuildingCostChart({ rows, highlight }: { rows: BuildingCostBar[]; highlight?: string }) {
  const withInvoices = rows.some(r => r.invoiced);
  const perRow = withInvoices ? 34 : 26;
  return <CostCanvas height={Math.max(160, rows.length * perRow + 50)} build={c => ({
    type: "bar",
    data: {
      labels: rows.map(r => r.building),
      datasets: [
        { label: "Actual (est.)", data: rows.map(r => r.actual), backgroundColor: rows.map(r => (r.building === highlight ? c.yellow : c.accent)), ...bar },
        { label: "Scheduled", data: rows.map(r => r.scheduled), backgroundColor: c.accentMuted, ...bar },
        ...(withInvoices ? [{ label: "Invoiced", data: rows.map(r => r.invoiced ?? 0), backgroundColor: c.green, ...bar }] : []),
      ],
    },
    options: {
      indexAxis: "y", responsive: true, maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      scales: axes(c, true),
      plugins: plugins(c),
    },
  } as ChartConfiguration)} />;
}

// Two series per label, e.g. invoiced vs. estimated per building.
export function PairBarChart({ labels, a, b }: { labels: string[]; a: { label: string; data: number[] }; b: { label: string; data: number[] } }) {
  return <CostCanvas build={c => ({
    type: "bar",
    data: {
      labels,
      datasets: [
        { label: a.label, data: a.data, backgroundColor: c.green, ...bar },
        { label: b.label, data: b.data, backgroundColor: c.accent, ...bar },
      ],
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      scales: axes(c, false),
      plugins: plugins(c),
    },
  } as ChartConfiguration)} />;
}
