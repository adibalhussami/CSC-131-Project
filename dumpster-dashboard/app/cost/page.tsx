import type { PickupRecord } from "@prisma/client";
import { isStaff, requireUser } from "@/lib/auth";
import { getBuildingNames } from "@/lib/buildings";
import { computeCostMetrics, rankBuildingsByCost, type BuildingCost } from "@/lib/costMetrics";
import { fmtNum, getCostRates, signedUsd, usd, usd0 } from "@/lib/costs";
import { CAMPUS_WIDE, invoiceTotals, searchInvoices } from "@/lib/invoices";
import { periodDelta, resolvePeriod } from "@/lib/metrics";
import { WASTE_STREAMS, distinctDrivers, needsAttention, parseFilter, searchRecords, type SearchParams } from "@/lib/records";
import { dayKey, eyebrowDate } from "@/lib/time";
import { CostComparisonChart } from "../Charts";
import PageHeader from "../components/PageHeader";
import DeltaBadge from "../DeltaBadge";
import FilterBar from "../FilterBar";
import { createInvoice, deleteInvoice } from "../opsActions";
import { PairBarChart } from "./CostCharts";
import "./cost.css";

export const metadata = { title: "Cost" };

const RANK_LIMIT = 12;
const INVOICE_LIMIT = 25;
const DEFAULT_DAYS = 30;
// Invoices within this fraction of the estimate count as on target.
const VARIANCE_TOLERANCE = 0.05;
const STREAM_LABEL: Record<string, string> = { LANDFILL: "Landfill", RECYCLING: "Recycling", ORGANICS: "Organics" };
const pct = (n: number) => `${Math.round(n * 100)}%`;
const pct1 = (n: number) => `${(n * 100).toFixed(1)}%`;
const signedPct = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${(Math.abs(n) * 100).toFixed(1)}%`;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() || undefined;

// The GET params a form on this page should carry along, minus the ones it sets itself.
function Hidden({ sp, omit }: { sp: SearchParams; omit: string[] }) {
  const keep = ["building", "driverName", "wasteStream", "from", "to", "range", "a", "b", "rank"].filter(k => !omit.includes(k) && one(sp[k]));
  return <>{keep.map(k => <input key={k} type="hidden" name={k} value={one(sp[k])} />)}</>;
}

function buildingStats(name: string, records: PickupRecord[], ranking: BuildingCost[], invoiced: Map<string, number>) {
  const rs = records.filter(r => r.building === name);
  const rank = ranking.findIndex(b => b.building === name);
  const cost = ranking[rank];
  return {
    name,
    rank: cost && cost.actualCost > 0 ? rank + 1 : null,
    actualCost: cost?.actualCost ?? 0,
    scheduledCost: cost?.scheduledCost ?? 0,
    share: cost?.share ?? 0,
    pickups: rs.length,
    problems: rs.filter(needsAttention).length,
    avgFullness: rs.length ? rs.reduce((s, r) => s + r.fullnessPercent, 0) / rs.length : null,
    invoiced: invoiced.get(name) ?? 0,
  };
}

// Invoiced minus estimated. Paying more than estimated is the bad direction.
function variance(invoiced: number, estimated: number) {
  const diff = invoiced - estimated;
  const ratio = estimated ? diff / estimated : null;
  const tone = ratio !== null && Math.abs(ratio) < VARIANCE_TOLERANCE ? "neutral" : diff > 0 ? "bad" : "good";
  const label = tone === "neutral" ? "On target" : diff > 0 ? "Over estimate" : "Under estimate";
  return { diff, ratio, tone, label };
}

export default async function CostPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const session = await requireUser();
  const isAdmin = session.role === "ADMIN";
  // Every staff member can add and delete invoices.
  const canEdit = isStaff(session);
  const sp = await searchParams;
  const period = resolvePeriod(parseFilter(sp), one(sp.range) === "all", DEFAULT_DAYS);
  const filter = period.filter;
  // Campus-wide data (every building, same other filters) drives the ranking
  // and comparison; the selected building narrows everything else.
  const campusFilter = { ...filter, building: undefined };
  const prevCampus = period.previous ? { ...period.previous, building: undefined } : null;
  const [allRecords, drivers, rates, buildingNames, allInvoices, prevAllRecords, prevAllInvoices] = await Promise.all([
    searchRecords(campusFilter), distinctDrivers(), getCostRates(), getBuildingNames(), searchInvoices(campusFilter),
    prevCampus ? searchRecords(prevCampus) : Promise.resolve([]),
    prevCampus ? searchInvoices(prevCampus) : Promise.resolve([]),
  ]);
  const ofBuilding = <T extends { building: string | null }>(xs: T[]) => (filter.building ? xs.filter(x => x.building === filter.building) : xs);
  const records = ofBuilding(allRecords);
  const invoices = ofBuilding(allInvoices);
  const m = computeCostMetrics(records, filter, rates);
  const ranking = rankBuildingsByCost(computeCostMetrics(allRecords, campusFilter, rates).costByBuilding);
  const campusTotal = ranking.reduce((s, b) => s + b.actualCost, 0);
  const costed = ranking.filter(b => b.actualCost > 0);
  const inv = invoiceTotals(invoices);
  const invoicedByBuilding = new Map(invoiceTotals(allInvoices).byBuilding.map(r => [r.building, r.total]));
  const buildings = [...new Set([...buildingNames, ...ranking.map(b => b.building)])].sort();

  // Previous equal-length period, same filters, for the KPI deltas.
  const vs = period.prevLabel;
  const prevRecords = ofBuilding(prevAllRecords);
  const prevInvoices = ofBuilding(prevAllInvoices);
  const prevM = period.previous && prevRecords.length ? computeCostMetrics(prevRecords, period.previous, rates) : null;
  const prevInv = prevInvoices.length ? invoiceTotals(prevInvoices) : null;
  const deltas = {
    actual: prevM && periodDelta(m.totalActualCost, prevM.totalActualCost, "down"),
    invoiced: prevInv && periodDelta(inv.total, prevInv.total, "down"),
    savings: prevM && periodDelta(m.estimatedSavings, prevM.estimatedSavings, "up"),
    unnecessary: prevM && periodDelta(m.unnecessaryPickupCost, prevM.unnecessaryPickupCost, "down"),
  };

  const showAllRanks = one(sp.rank) === "all";
  const rankRows = (showAllRanks ? ranking : ranking.slice(0, RANK_LIMIT)).filter(b => b.actualCost > 0 || b.scheduledCost > 0);
  const selected = filter.building ? ranking.find(b => b.building === filter.building) : undefined;
  if (selected && !rankRows.includes(selected)) rankRows.push(selected);
  const topShare = Math.max(0, ...rankRows.map(b => b.share));

  const query = new URLSearchParams(
    Object.entries(sp).flatMap(([k, v]) => (one(v) && !["invoice", "invoiceError", "invoices"].includes(k) ? [[k, one(v)!]] : [])),
  );
  const here = (changes: Record<string, string | undefined>) => {
    const q = new URLSearchParams(query);
    Object.entries(changes).forEach(([k, v]) => (v ? q.set(k, v) : q.delete(k)));
    const s = q.toString();
    return `/cost${s ? `?${s}` : ""}`;
  };
  const returnTo = here({});

  const cmpA = one(sp.a);
  const cmpB = one(sp.b);
  const compare = cmpA && cmpB && cmpA !== cmpB
    ? [cmpA, cmpB].map(b => buildingStats(b, allRecords, ranking, invoicedByBuilding))
    : null;

  const v = variance(inv.total, m.totalActualCost);
  const varianceMax = Math.max(inv.total, m.totalActualCost, 1);
  const invoiceRows = one(sp.invoices) === "all" ? invoices : invoices.slice(0, INVOICE_LIMIT);
  const invoiceChart = inv.byBuilding.slice(0, 8);
  const invoiceError = canEdit ? one(sp.invoiceError) : undefined;
  const totals = m.costByBuilding.reduce(
    (t, r) => ({ scheduledPickups: t.scheduledPickups + r.scheduledPickups, actualPickups: t.actualPickups + r.actualPickups }),
    { scheduledPickups: 0, actualPickups: 0 },
  );

  return (
    <main>
      <PageHeader
        title={<>Cost{filter.building && <>: {filter.building}</>}</>}
        eyebrow={<><span className="dot" /><span>Data as of {eyebrowDate(new Date())}</span></>}
      />

      <form className="filter-bar cost-building-bar" action="/cost" method="get">
        <div>
          <label htmlFor="cost-building">Building</label>
          <select id="cost-building" name="building" defaultValue={filter.building ?? ""}>
            <option value="">All buildings</option>
            {buildings.map(b => <option key={b} value={b}>{b}</option>)}
          </select>
        </div>
        <Hidden sp={sp} omit={["building"]} />
        <button type="submit">Show</button>
        {filter.building && <a className="btn btn-secondary btn-small" href={here({ building: undefined })}>Show all buildings</a>}
      </form>

      <p className="page-intro">
        Estimates are based on per-pickup rates
        {isAdmin ? <> set on <a href="/admin/rates">Admin Panel &gt; Cost Rates</a></> : " set by an admin"}; scheduled figures assume every
        bin is collected on its listed weekly schedule over {fmtNum(m.weeks, 1)} week{m.weeks === 1 ? "" : "s"}. Invoiced figures are
        the hauler invoices entered below.
        {period.isDefault && <> Showing the last {DEFAULT_DAYS} days by default.</>}
      </p>

      <FilterBar action="/cost" filter={filter} drivers={drivers} defaultDays={DEFAULT_DAYS} keep={{ a: cmpA, b: cmpB, rank: one(sp.rank) }} />

      <p className="card cost-callout">
        {costed.length === 0 ? "No pickups match these filters yet, so there's nothing to compare."
          : filter.building ? (selected && selected.actualCost > 0
            ? <><b>{filter.building}</b> ranks #{ranking.indexOf(selected) + 1} of {costed.length} buildings: {usd0(selected.actualCost)} ({pct1(selected.share)} of the {usd0(campusTotal)} estimated campus-wide). <b>{costed[0].building}</b> costs the most at {usd0(costed[0].actualCost)}.</>
            : <><b>{filter.building}</b> has no logged pickups for these filters. <b>{costed[0].building}</b> costs the most at {usd0(costed[0].actualCost)}.</>)
          : <>
            <b>{costed[0].building}</b> costs the most: {usd0(costed[0].actualCost)} ({pct1(costed[0].share)} of the {usd0(campusTotal)} estimated
            across {costed.length} building{costed.length === 1 ? "" : "s"}).
            {costed.length > 1 && <> Next: {costed.slice(1, 3).map(b => `${b.building} (${usd0(b.actualCost)})`).join(" and ")}.</>}
          </>}
      </p>

      <div className="scorecards cost-kpis">
        <div className="card scorecard">
          <div className="label">Actual Cost (est.)</div>
          <div className="value">{usd0(m.totalActualCost)}</div>
          <DeltaBadge delta={deltas.actual} vs={vs} />
          <div className="sub">{fmtNum(totals.actualPickups)} pickups &times; rate</div>
        </div>
        <div className="card scorecard">
          <div className="label">Invoiced</div>
          <div className="value">{usd0(inv.total)}</div>
          <DeltaBadge delta={deltas.invoiced} vs={vs} />
          <div className="sub">{invoices.length ? `${fmtNum(invoices.length)} invoice${invoices.length === 1 ? "" : "s"}` : "No invoices for these filters"}</div>
        </div>
        <div className="card scorecard">
          <div className="label">Scheduled Cost</div>
          <div className="value">{usd0(m.totalScheduledCost)}</div>
          <div className="sub">{fmtNum(totals.scheduledPickups, 1)} pickups on the weekly schedule</div>
        </div>
        <div className="card scorecard">
          <div className="label">Estimated Savings</div>
          <div className={`value ${m.estimatedSavings >= 0 ? "num-good" : "num-bad"}`}>{usd0(m.estimatedSavings)}</div>
          <DeltaBadge delta={deltas.savings} vs={vs} />
          <div className="sub">Scheduled minus actual</div>
        </div>
        <div className="card scorecard">
          <div className="label">Unnecessary Pickup Cost</div>
          <div className={`value ${m.unnecessaryPickupCost > 0 ? "num-warn" : ""}`}>{usd0(m.unnecessaryPickupCost)}</div>
          <DeltaBadge delta={deltas.unnecessary} vs={vs} />
          <div className="sub">{fmtNum(m.unnecessaryPickupCount)} pickup{m.unnecessaryPickupCount === 1 ? "" : "s"} logged under 50% full</div>
        </div>
      </div>

      <section className="card cost-variance" aria-labelledby="variance-title">
        <div className="cost-section-head">
          <h2 id="variance-title">Estimated vs. Invoiced</h2>
          {invoices.length > 0 && <span className={`variance-pill delta-${v.tone}`}>{v.label}</span>}
        </div>
        {invoices.length === 0 ? (
          <p className="cost-help">
            No hauler invoices fall in this period{canEdit ? <>. <a href="#invoices">Add one below</a> to compare billing against the estimate.</> : ", so there's nothing to reconcile yet."}
          </p>
        ) : <>
          <div className="variance-grid">
            <div className="variance-figure">
              <span className="label">Estimated</span>
              <b>{usd(m.totalActualCost)}</b>
              <div className="variance-bar"><span className="variance-est" style={{ width: `${(m.totalActualCost / varianceMax) * 100}%` }} /></div>
            </div>
            <div className="variance-figure">
              <span className="label">Invoiced</span>
              <b>{usd(inv.total)}</b>
              <div className="variance-bar"><span className="variance-inv" style={{ width: `${(inv.total / varianceMax) * 100}%` }} /></div>
            </div>
            <div className={`variance-figure variance-diff num-${v.tone}`}>
              <span className="label">Variance</span>
              <b>{signedUsd(v.diff)}</b>
              <small>{v.ratio === null ? "No estimate to compare" : `${signedPct(v.ratio)} vs. estimate`}</small>
            </div>
          </div>
          <p className="cost-help">
            {v.tone === "neutral" ? `Billing is within ${pct(VARIANCE_TOLERANCE)} of the pickup-based estimate.`
              : v.diff > 0 ? "The hauler billed more than logged pickups account for. Check for missed logs or extra charges."
                : "The hauler billed less than logged pickups account for. Invoices for this period may still be outstanding."}
          </p>
        </>}
      </section>

      <section className="card cost-rank-card">
        <div className="cost-section-head">
          <h2>Cost by Building</h2>
          {ranking.length > RANK_LIMIT && (
            <a href={here({ rank: showAllRanks ? undefined : "all" })}>
              {showAllRanks ? `Show top ${RANK_LIMIT}` : `Show all ${ranking.length}`}
            </a>
          )}
        </div>
        <p className="cost-help">
          Highest estimated cost first, all waste streams combined. Share is of the {usd0(campusTotal)} campus-wide estimate
          {filter.building && <>; {filter.building} is highlighted</>}.
        </p>
        {rankRows.length ? (
          <table className="stack-table cost-rank-table">
            <thead>
              <tr>
                <th className="num">#</th><th>Building</th><th className="num">Pickups</th><th className="num">Est. cost</th>
                <th>Share of total</th><th className="num">Scheduled</th><th className="num">Invoiced</th><th className="num">Invoiced vs. est.</th>
              </tr>
            </thead>
            <tbody>
              {rankRows.map(b => {
                const rank = ranking.indexOf(b);
                const billed = invoicedByBuilding.get(b.building) ?? 0;
                const bv = variance(billed, b.actualCost);
                return (
                  <tr key={b.building} className={b.building === filter.building ? "is-selected" : undefined}>
                    <td className="num" data-label="Rank">{b.actualCost > 0 ? rank + 1 : "—"}</td>
                    <td data-label="Building"><a href={here({ building: b.building })}>{b.building}</a></td>
                    <td className="num" data-label="Pickups">{fmtNum(b.actualPickups)}</td>
                    <td className="num" data-label="Est. cost"><b>{usd(b.actualCost)}</b></td>
                    <td data-label="Share of total">
                      <div className="share-cell">
                        <div className="share-bar"><span style={{ width: `${topShare ? (b.share / topShare) * 100 : 0}%` }} /></div>
                        <span className="num">{pct1(b.share)}</span>
                      </div>
                    </td>
                    <td className="num" data-label="Scheduled">{usd(b.scheduledCost)}</td>
                    <td className="num" data-label="Invoiced">{billed ? usd(billed) : "—"}</td>
                    <td className={`num ${billed ? `num-${bv.tone}` : ""}`} data-label="Invoiced vs. est.">
                      {billed ? <>{signedUsd(bv.diff)}{bv.ratio !== null && <small> ({signedPct(bv.ratio)})</small>}</> : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : <p className="empty-state">No pickups or scheduled service match these filters.</p>}
      </section>

      <section className="card cost-compare-card" id="compare">
        <h2>Compare Two Buildings</h2>
        <form className="filter-bar" action="/cost#compare" method="get">
          {(["a", "b"] as const).map((k, i) => (
            <div key={k}>
              <label htmlFor={`cmp-${k}`}>Building {i + 1}</label>
              <select id={`cmp-${k}`} name={k} defaultValue={(k === "a" ? cmpA : cmpB) ?? costed[i]?.building ?? ""}>
                <option value="">Choose&hellip;</option>
                {buildings.map(b => <option key={b} value={b}>{b}</option>)}
              </select>
            </div>
          ))}
          <Hidden sp={sp} omit={["a", "b"]} />
          <button type="submit">Compare</button>
        </form>
        {compare ? <>
          <p className="cost-compare-verdict">
            {compare[0].actualCost === compare[1].actualCost ? <>Both buildings cost the same: {usd(compare[0].actualCost)}.</> : (() => {
              const [hi, lo] = compare[0].actualCost > compare[1].actualCost ? compare : [compare[1], compare[0]];
              return <><b>{hi.name}</b> costs {usd(hi.actualCost - lo.actualCost)} more than <b>{lo.name}</b>
                {lo.actualCost > 0 && <> ({fmtNum(Math.round((hi.actualCost / lo.actualCost - 1) * 100))}% more)</>}.</>;
            })()}
          </p>
          <div className="cost-compare">
            {compare.map(c => (
              <dl key={c.name} className="cost-compare-col">
                <dt className="cost-compare-name">{c.name}</dt><dd>{c.rank ? `#${c.rank} of ${costed.length}` : "No pickups"}</dd>
                <dt>Actual cost (est.)</dt><dd>{usd(c.actualCost)} <small>({pct1(c.share)})</small></dd>
                <dt>Scheduled cost</dt><dd>{usd(c.scheduledCost)}</dd>
                <dt>Invoiced</dt><dd>{usd(c.invoiced)}</dd>
                <dt>Pickups</dt><dd>{fmtNum(c.pickups)}</dd>
                <dt>Problem pickups</dt><dd>{fmtNum(c.problems)}</dd>
                <dt>Avg fullness</dt><dd>{c.avgFullness === null ? "—" : `${c.avgFullness.toFixed(1)}%`}</dd>
              </dl>
            ))}
          </div>
        </> : <p className="cost-help">Pick two different buildings to see them side by side.</p>}
      </section>

      <div className="charts-grid">
        <div className="card chart-card">
          <h2>Scheduled vs. Actual Cost by Waste Stream</h2>
          <CostComparisonChart scheduled={m.scheduledCostByStream} actual={m.actualCostByStream} />
        </div>
        <div className="card chart-card">
          <h2>Invoiced vs. Estimated</h2>
          {invoices.length
            ? <PairBarChart
              labels={["Total", ...invoiceChart.map(r => r.building)]}
              a={{ label: "Invoiced", data: [inv.total, ...invoiceChart.map(r => r.total)] }}
              b={{ label: "Estimated", data: [m.totalActualCost, ...invoiceChart.map(r => (r.building === CAMPUS_WIDE ? 0 : ranking.find(x => x.building === r.building)?.actualCost ?? 0))] }}
            />
            : <p className="empty-state">No invoices for these filters{canEdit ? ". Add one below." : "."}</p>}
        </div>
      </div>

      <section className="card cost-invoices" id="invoices">
        <div className="cost-section-head">
          <h2>Hauler Invoices</h2>
          {invoices.length > 0 && <span className="cost-help">{fmtNum(invoices.length)} invoice{invoices.length === 1 ? "" : "s"} · {usd(inv.total)}</span>}
        </div>
        <p className="cost-help">
          Filtered by the building, waste stream and invoice date range above. Invoices with no building count as campus-wide
          {filter.building ? " and are hidden while a building is selected" : ""}.
        </p>
        {canEdit && one(sp.invoice) === "added" && <p className="banner">Invoice added.</p>}
        {canEdit && one(sp.invoice) === "deleted" && <p className="banner">Invoice deleted.</p>}
        {invoiceError && <p className="banner banner-error">{invoiceError.slice(0, 120)}</p>}

        {canEdit && (
          <details className="cost-invoice-add" open={!!invoiceError}>
            <summary className="btn btn-secondary btn-small">Add an invoice</summary>
            <form className="record-form cost-invoice-form" action={createInvoice}>
              <input type="hidden" name="returnTo" value={returnTo} />
              <div><label htmlFor="inv-number">Invoice #</label><input id="inv-number" name="invoiceNumber" maxLength={60} /></div>
              <div><label htmlFor="inv-vendor">Vendor</label><input id="inv-vendor" name="vendor" maxLength={100} placeholder="e.g. Republic Services" /></div>
              <div><label htmlFor="inv-date">Invoice date</label><input id="inv-date" name="invoiceDate" type="date" required defaultValue={dayKey(new Date())} /></div>
              <div><label htmlFor="inv-amount">Amount (USD)</label><input id="inv-amount" name="amountUsd" type="number" min="0.01" step="0.01" required /></div>
              <div><label htmlFor="inv-start">Service period start</label><input id="inv-start" name="periodStart" type="date" /></div>
              <div><label htmlFor="inv-end">Service period end</label><input id="inv-end" name="periodEnd" type="date" /></div>
              <div>
                <label htmlFor="inv-building">Building</label>
                <select id="inv-building" name="building" defaultValue={filter.building ?? ""}>
                  <option value="">Campus-wide / not one building</option>
                  {buildingNames.map(b => <option key={b} value={b}>{b}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="inv-stream">Waste stream</label>
                <select id="inv-stream" name="wasteStream" defaultValue={filter.wasteStream ?? ""}>
                  <option value="">All / mixed</option>
                  {WASTE_STREAMS.map(s => <option key={s} value={s}>{STREAM_LABEL[s] ?? s}</option>)}
                </select>
              </div>
              <div className="cost-invoice-notes"><label htmlFor="inv-notes">Notes</label><input id="inv-notes" name="notes" maxLength={500} /></div>
              <div className="cost-invoice-submit"><button className="btn" type="submit">Save Invoice</button></div>
            </form>
          </details>
        )}

        {invoices.length > 0 ? <>
          <table className="stack-table">
            <thead>
              <tr><th>Date</th><th>Invoice</th><th>Building</th><th>Stream</th><th>Service period</th><th className="num">Amount</th><th>Notes</th>{canEdit && <th></th>}</tr>
            </thead>
            <tbody>
              {invoiceRows.map(i => (
                <tr key={i.id}>
                  <td data-label="Date">{dayKey(i.invoiceDate)}</td>
                  <td data-label="Invoice">{[i.invoiceNumber && `#${i.invoiceNumber}`, i.vendor].filter(Boolean).join(" · ") || "—"}</td>
                  <td data-label="Building">{i.building ?? CAMPUS_WIDE}</td>
                  <td data-label="Stream">{i.wasteStream ? STREAM_LABEL[i.wasteStream] ?? i.wasteStream : "All"}</td>
                  <td data-label="Service period">{i.periodStart || i.periodEnd ? `${i.periodStart ? dayKey(i.periodStart) : "…"} to ${i.periodEnd ? dayKey(i.periodEnd) : "…"}` : "—"}</td>
                  <td className="num" data-label="Amount"><b>{usd(i.amountUsd)}</b></td>
                  <td data-label="Notes">{i.notes ?? ""}</td>
                  {canEdit && (
                    <td>
                      <form action={deleteInvoice}>
                        <input type="hidden" name="id" value={i.id} />
                        <input type="hidden" name="returnTo" value={returnTo} />
                        <button className="btn btn-secondary btn-small" type="submit">Delete</button>
                      </form>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {invoices.length > invoiceRows.length && (
            <p className="cost-help">Showing the {INVOICE_LIMIT} most recent. <a href={`${here({ invoices: "all" })}#invoices`}>Show all {fmtNum(invoices.length)}</a></p>
          )}
          {inv.byBuilding.length > 1 && (
            <div className="cost-invoice-totals">
              <h3>Invoiced by building</h3>
              <ul>
                {inv.byBuilding.map(r => (
                  <li key={r.building}><span>{r.building}</span><b>{usd(r.total)}</b><small>{r.count} invoice{r.count === 1 ? "" : "s"}</small></li>
                ))}
              </ul>
            </div>
          )}
        </> : <p className="empty-state">No invoices match these filters.</p>}
      </section>

      <div className="card">
        <h2 style={{ marginTop: 0 }}>Cost by Building &amp; Waste Stream</h2>
        <table className="stack-table cost-detail-table">
          <thead>
            <tr>
              <th>Building</th><th>Waste Stream</th><th className="num">Containers</th>
              <th className="num">Scheduled/wk</th><th className="num">Scheduled Pickups</th><th className="num">Actual Pickups</th>
              <th className="num">Scheduled Cost</th><th className="num">Actual Cost</th><th className="num">Savings</th>
            </tr>
          </thead>
          <tbody>
            {m.costByBuilding.map(r => {
              const saved = r.scheduledCost - r.actualCost;
              return (
                <tr key={`${r.building} ${r.wasteStream}`}>
                  <td data-label="Building">{r.building}</td>
                  <td data-label="Waste Stream">{STREAM_LABEL[r.wasteStream] ?? r.wasteStream}</td>
                  <td className="num" data-label="Containers">{fmtNum(r.containerQty)}</td>
                  <td className="num" data-label="Scheduled/wk">{fmtNum(r.scheduledPickupsPerWeek, 1)}</td>
                  <td className="num" data-label="Scheduled Pickups">{fmtNum(r.scheduledPickups, 1)}</td>
                  <td className="num" data-label="Actual Pickups">{fmtNum(r.actualPickups)}</td>
                  <td className="num" data-label="Scheduled Cost">{usd(r.scheduledCost)}</td>
                  <td className="num" data-label="Actual Cost">{usd(r.actualCost)}</td>
                  <td className={`num ${saved > 0 ? "num-good" : saved < 0 ? "num-bad" : ""}`} data-label="Savings">{signedUsd(saved)}</td>
                </tr>
              );
            })}
          </tbody>
          {m.costByBuilding.length > 1 && (
            <tfoot>
              <tr>
                <th colSpan={4}>Total</th>
                <td className="num" data-label="Scheduled Pickups">{fmtNum(totals.scheduledPickups, 1)}</td>
                <td className="num" data-label="Actual Pickups">{fmtNum(totals.actualPickups)}</td>
                <td className="num" data-label="Scheduled Cost">{usd(m.totalScheduledCost)}</td>
                <td className="num" data-label="Actual Cost">{usd(m.totalActualCost)}</td>
                <td className={`num ${m.estimatedSavings > 0 ? "num-good" : m.estimatedSavings < 0 ? "num-bad" : ""}`} data-label="Savings">{signedUsd(m.estimatedSavings)}</td>
              </tr>
            </tfoot>
          )}
        </table>
        {m.costByBuilding.length === 0 && <p className="empty-state">No scheduled service matches these filters.</p>}
      </div>
    </main>
  );
}
