import type { PickupRecord } from "@prisma/client";
import { requireUser } from "@/lib/auth";
import { computeDeltas, computeMetrics, resolvePeriod } from "@/lib/metrics";
import { distinctDrivers, filterQuery, parseFilter, searchRecords, statusOf, type SearchParams } from "@/lib/records";
import { eyebrowDate, TZ } from "@/lib/time";
import { BuildingChart, CountBarChart, Sparkline, StatusChart, TrendChart } from "./Charts";
import PageHeader from "./components/PageHeader";
import DeltaBadge from "./DeltaBadge";
import FilterBar from "./FilterBar";
import TaskSummary from "./tasks/TaskSummary";
import "./dashboard.css";

const ATTENTION_ROWS = 6;
const BUILDING_BARS = 8;
const PROBLEM_BUILDINGS = 5;
const DEFAULT_DAYS = 30;

const STREAM_LABEL: Record<string, string> = { LANDFILL: "Landfill", RECYCLING: "Recycling", ORGANICS: "Organics" };
const WEEKDAY_LONG: Record<string, string> = { Mon: "Monday", Tue: "Tuesday", Wed: "Wednesday", Thu: "Thursday", Fri: "Friday", Sat: "Saturday", Sun: "Sunday" };
const dayFmt = new Intl.DateTimeFormat("en-US", { timeZone: TZ, month: "short", day: "numeric" });
const num = (n: number) => n.toLocaleString("en-US");
const share = (n: number) => `${Math.round(n * 100)}%`;
const plural = (n: number, one: string, many = one + "s") => `${num(n)} ${n === 1 ? one : many}`;
const hourLabel = (h: number) => `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`;

function fullnessNote(avg: number) {
  if (avg >= 80) return "Bins are nearly full when picked up. Consider more frequent pickups.";
  if (avg >= 50) return "Most bins are about half full or more at pickup.";
  return "Most bins still have plenty of room at pickup.";
}

function issuesOf(r: PickupRecord) {
  const out = [`${r.fullnessPercent}% full`];
  if (r.overflow) out.push("overflowing");
  if (r.contamination === "A_LITTLE") out.push("some contamination");
  if (r.contamination === "A_LOT") out.push("heavy contamination");
  return out;
}

const toneOf = (r: PickupRecord) => (r.overflow || statusOf(r.fullnessPercent) === "RED" ? "red" : "yellow");

export default async function DashboardPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireUser();
  const sp = await searchParams;
  const period = resolvePeriod(parseFilter(sp), [sp.range].flat()[0] === "all", DEFAULT_DAYS);
  const filter = period.filter;
  const [records, previous, drivers] = await Promise.all([
    searchRecords(filter),
    period.previous ? searchRecords(period.previous) : Promise.resolve(null),
    distinctDrivers(),
  ]);
  const m = computeMetrics(records);
  const deltas = previous ? computeDeltas(records, previous) : null;
  const vs = period.prevLabel;
  const qs = filterQuery(filter);

  const attention = m.binsNeedingAttention;
  const overflowing = attention.filter(r => r.overflow).length;
  const full = attention.filter(r => statusOf(r.fullnessPercent) === "RED").length;
  const contaminated = attention.filter(r => r.contamination !== "NONE").length;
  const tone = m.totalPickups === 0 ? "none" : attention.length === 0 ? "green" : attention.some(r => toneOf(r) === "red") ? "red" : "yellow";
  const avgTone = statusOf(m.averageFullness).toLowerCase();
  const fullest = Object.fromEntries(m.fullestBuildings.slice(0, BUILDING_BARS));
  const rateOf = (n: number) => (m.totalPickups ? ` (${share(n / m.totalPickups)} of pickups)` : "");

  return (
    <main className="dashboard">
      <PageHeader
        title="Campus Overview"
        eyebrow={<><span className="dot" /><span>Data as of {eyebrowDate(new Date())}</span></>}
        description={<span className="dash-period">
          {period.isDefault ? <>Showing the <b>last {DEFAULT_DAYS} days</b> by default</> : <>Showing <b>{period.label === "All time" ? "all time" : period.label}</b></>}
          {vs ? <>, compared with the {vs.replace("prev.", "previous")}.</> : "."}
        </span>}
      />

      <FilterBar action="/" filter={filter} drivers={drivers} defaultDays={DEFAULT_DAYS} />

      <section className={`dash-headline tone-${tone}`} aria-live="polite">
        <span className="dash-headline-icon" aria-hidden="true">{tone === "green" ? "✓" : tone === "none" ? "–" : "!"}</span>
        <div className="dash-headline-text">
          {tone === "none" ? (
            <>
              <h2>No pickups found</h2>
              <p>Nothing was logged for these filters. Try a wider date range or clear the filters.</p>
            </>
          ) : tone === "green" ? (
            <>
              <h2>All clear</h2>
              <p>None of the {plural(m.binCount, "bin")} picked up in this period need attention.</p>
            </>
          ) : (
            <>
              <h2>{plural(attention.length, "bin")} need{attention.length === 1 ? "s" : ""} attention</h2>
              <p>
                Based on each bin&apos;s latest pickup:{" "}
                {[overflowing && `${overflowing} overflowing`, full && `${full} 80% full or more`, contaminated && `${contaminated} contaminated`].filter(Boolean).join(", ")}.
              </p>
            </>
          )}
        </div>
        {tone !== "none" && tone !== "green" && <a className="btn btn-small" href={`/map${qs}`}>Plan a route</a>}
      </section>

      <div className="bento">
        <div className="card scorecard kpi span-3">
          <div className="label">Pickups</div>
          <div className="value">{num(m.totalPickups)}</div>
          <DeltaBadge delta={deltas?.pickups} vs={vs} />
          <div className="sub">
            {period.days && m.totalPickups ? `About ${(m.totalPickups / period.days).toLocaleString("en-US", { maximumFractionDigits: 1 })} a day` : "Pickups logged in this period"}
          </div>
          {Object.keys(m.pickupCountTrend).length > 1 && <Sparkline data={m.pickupCountTrend} />}
        </div>
        <div className="card scorecard kpi span-3">
          <div className="label">Average fullness</div>
          <div className={`value status-text-${avgTone}`}>{m.totalPickups ? `${Math.round(m.averageFullness)}%` : "–"}</div>
          <DeltaBadge delta={deltas?.averageFullness} vs={vs} />
          <div className="sub">{m.totalPickups ? fullnessNote(m.averageFullness) : "No pickups yet"}</div>
        </div>
        <div className="card scorecard kpi span-3">
          <div className="label">Overflowing</div>
          <div className={`value status-text-${m.overflowCount ? "red" : "green"}`}>{num(m.overflowCount)}</div>
          <DeltaBadge delta={deltas?.overflow} vs={vs} />
          <div className="sub">Pickups with trash spilling out{rateOf(m.overflowCount)}</div>
        </div>
        <div className="card scorecard kpi span-3">
          <div className="label">Contaminated</div>
          <div className={`value status-text-${m.contaminationCount ? "yellow" : "green"}`}>{num(m.contaminationCount)}</div>
          <DeltaBadge delta={deltas?.contamination} vs={vs} />
          <div className="sub">Pickups with the wrong items mixed in{rateOf(m.contaminationCount)}</div>
        </div>

        <section className="card chart-card chart-lg span-8">
          <h2>How full were bins each day?</h2>
          <p className="chart-note">Average fullness of each day&apos;s pickups, with the 7-day average</p>
          {m.totalPickups ? <TrendChart data={m.fullnessTrend} /> : <p className="empty-state">No pickups in this period.</p>}
        </section>
        <section className="card chart-card chart-lg span-4">
          <h2>How full were bins at pickup?</h2>
          <p className="chart-note">Share of all pickups in this period</p>
          {m.totalPickups ? <StatusChart data={m.statusDistribution} /> : <p className="empty-state">No pickups in this period.</p>}
        </section>

        <section className="card dash-attention span-7">
          <div className="dash-card-head">
            <h2>Needs attention</h2>
            {attention.length > 0 && <span className="dash-count">{attention.length}</span>}
          </div>
          {attention.length === 0 ? (
            <p className="empty-state">Nothing needs attention right now.</p>
          ) : (
            <ul className="attention-list">
              {attention.slice(0, ATTENTION_ROWS).map(r => (
                <li key={r.id} className={`attention-item tone-${toneOf(r)}`}>
                  <span className="attention-dot" aria-hidden="true" />
                  <a href={`/records?building=${encodeURIComponent(r.building)}`}>
                    <b>{r.building}</b> <span className="attention-where">{r.location}, {STREAM_LABEL[r.wasteStream] ?? r.wasteStream}</span>
                    <span className="attention-meta">{issuesOf(r).join(", ")} · {dayFmt.format(r.collectionDate)}</span>
                  </a>
                </li>
              ))}
            </ul>
          )}
          <a className="dash-more" href={`/records${qs}`}>
            {attention.length > ATTENTION_ROWS ? `See all ${attention.length} in Records →` : "Open all records →"}
          </a>
        </section>
        <section className="card chart-card chart-fill span-5">
          <h2>Fullest buildings</h2>
          <p className="chart-note">Average fullness at pickup, top {Math.min(BUILDING_BARS, m.fullestBuildings.length)}</p>
          {m.fullestBuildings.length ? <BuildingChart data={fullest} /> : <p className="empty-state">No pickups in this period.</p>}
          {m.fullestBuildings.length > BUILDING_BARS && (
            <a className="dash-more" href={`/map${qs}`}>See all {m.fullestBuildings.length} buildings on the map →</a>
          )}
        </section>

        <section className="card span-6 dash-streams">
          <div className="dash-card-head"><h2>Pickups by waste stream</h2></div>
          <p className="chart-note">Share of pickups, average fullness and flagged pickups per stream</p>
          {m.totalPickups === 0 ? (
            <p className="empty-state">No pickups in this period.</p>
          ) : (
            <ul className="stream-list">
              {m.streams.map(s => (
                <li key={s.stream}>
                  <div className="stream-row">
                    <span className={`stream-swatch stream-${s.stream.toLowerCase()}`} aria-hidden="true" />
                    <a href={`/records${filterQuery({ ...filter, wasteStream: s.stream })}`}><b>{STREAM_LABEL[s.stream] ?? s.stream}</b></a>
                    <span className="stream-figure"><b>{num(s.pickups)}</b> <small>{share(s.share)}</small></span>
                  </div>
                  <div className="meter" role="img" aria-label={`${share(s.share)} of pickups`}>
                    <span className={`stream-${s.stream.toLowerCase()}`} style={{ width: `${s.share * 100}%` }} />
                  </div>
                  <div className="stream-meta">
                    {s.pickups ? <>{Math.round(s.averageFullness)}% full on average · {plural(s.problems, "flagged pickup")}</> : "No pickups"}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="card chart-card chart-md span-6">
          <h2>Busiest days</h2>
          <p className="chart-note">
            {m.busiestWeekday && m.busiestHour !== null
              ? <>Pickups by day of the week. Busiest on <b>{WEEKDAY_LONG[m.busiestWeekday]}s</b>, most often around <b>{hourLabel(m.busiestHour)}</b>.</>
              : "Pickups by day of the week"}
          </p>
          <CountBarChart data={m.pickupsByWeekday} />
        </section>

        <section className="card span-6">
          <div className="dash-card-head"><h2>Buildings with the most problems</h2></div>
          <p className="chart-note">Pickups that were overflowing, 80%+ full or contaminated</p>
          {m.topProblemBuildings.length === 0 ? (
            <p className="empty-state">No flagged pickups in this period.</p>
          ) : (
            <ol className="problem-list">
              {m.topProblemBuildings.slice(0, PROBLEM_BUILDINGS).map(b => (
                <li key={b.building}>
                  <a href={`/records?building=${encodeURIComponent(b.building)}`}>{b.building}</a>
                  <span>{plural(b.problemCount, "problem")}</span>
                </li>
              ))}
            </ol>
          )}
        </section>
        <section className="card dash-tasks span-6">
          <div className="dash-card-head"><h2>Tasks</h2></div>
          <TaskSummary />
          <a className="dash-more" href="/tasks">Open the task list →</a>
        </section>
      </div>
    </main>
  );
}
