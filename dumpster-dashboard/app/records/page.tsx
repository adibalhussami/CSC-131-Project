import { isStaff, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import {
  CONTAMINATION_LABEL, PAGE_SIZES, STREAM_LABEL, defaultDir, distinctDrivers, filterQuery, parseFilter, parseTableQuery, searchRecordsPage, tableQuery,
  type Filter, type SearchParams, type SortKey, type TableQuery,
} from "@/lib/records";
import { shortDate } from "@/lib/time";
import { importCsv } from "../actions";
import FilterBar from "../FilterBar";
import StatusChip from "../StatusChip";
import { BulkDeleteBar, RowCheckbox, SelectAll } from "./BulkSelect";
import "../admin/admin.css";
import "./records.css";

export const metadata = { title: "Pickup Records" };

const count = (n: number) => n.toLocaleString("en-US");

export default async function RecordsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const session = await requireUser();
  const sp = await searchParams;
  const filter = parseFilter(sp);
  const tq = parseTableQuery(sp);
  const [{ records, total, page, pageCount }, drivers] = await Promise.all([searchRecordsPage(filter, tq), distinctDrivers()]);
  // Photos are only taken for overflowing bins. Ids only; the images load from /records/photo/[id].
  const photos = await db.pickupPhoto.findMany({
    where: { recordId: { in: records.filter(r => r.overflow).map(r => r.id) } },
    select: { id: true, recordId: true },
    orderBy: { id: "asc" },
  });
  const photosByRecord = new Map<number, number[]>();
  photos.forEach(p => photosByRecord.set(p.recordId, [...(photosByRecord.get(p.recordId) ?? []), p.id]));

  const state: TableQuery = { ...tq, page };
  const href = (t: Partial<TableQuery>) => `/records${tableQuery(filter, { ...state, ...t })}`;
  const here = href({});
  const skipped = Number(sp.skipped) || 0;
  const deleted = sp.deleted !== undefined ? Number(sp.deleted) || 0 : undefined;
  const first = total ? (page - 1) * tq.pageSize + 1 : 0;
  const last = Math.min(page * tq.pageSize, total);
  const filtered = !!(filterQuery(filter) || tq.q);

  return (
    <main className="records-page">
      <h1 className="page-title">Pickup Records</h1>
      {sp.imported !== undefined && (
        <p className="banner" role="status">
          Imported {Number(sp.imported) || 0} record(s).{skipped > 0 && ` Skipped ${skipped} row(s) that couldn't be read.`}
        </p>
      )}
      {deleted !== undefined && <p className="banner" role="status">Deleted {deleted} record{deleted === 1 ? "" : "s"}.</p>}
      {sp.deleteError === "none" && <p className="banner banner-error" role="alert">Select at least one record to delete.</p>}
      {sp.deleteError === "confirm" && <p className="banner banner-error" role="alert">Tick the confirmation box to delete the selected records.</p>}

      <FilterBar action="/records" filter={filter} drivers={drivers}
        keep={{ q: tq.q, sort: tq.sort, dir: tq.dir, pageSize: String(tq.pageSize) }} />

      <div className="records-toolbar">
        <QuickSearch filter={filter} tq={tq} />
        <div className="records-toolbar-actions">
          {isStaff(session) && (
            <form action={importCsv} className="records-import">
              <input type="file" name="file" accept=".csv" required aria-label="CSV file to import" />
              <button className="btn btn-secondary" type="submit">Import CSV</button>
            </form>
          )}
          <a className="btn" href={`/records/export.csv${tableQuery(filter, { q: tq.q, sort: tq.sort, dir: tq.dir })}`} download>
            Export CSV <span className="records-export-count">({count(total)})</span>
          </a>
        </div>
      </div>

      <div className="card table-wrap records-card">
        <div className="records-card-head">
          <p className="records-summary" aria-live="polite">
            {total
              ? <>Showing <b>{count(first)}–{count(last)}</b> of <b>{count(total)}</b> record{total === 1 ? "" : "s"}</>
              : "No records"}
            {tq.q && <> matching &ldquo;{tq.q}&rdquo;</>}
          </p>
          {total > 0 && <BulkDeleteBar returnTo={here} />}
        </div>

        {total > 0 ? (
          <table className="records-table records-table-linked">
            <thead>
              <tr>
                <th className="col-check"><SelectAll /></th>
                <SortHeader label="When" sortKey="date" tq={tq} href={href} />
                <SortHeader label="Where" sortKey="building" tq={tq} href={href} />
                <SortHeader label="Driver" sortKey="driver" tq={tq} href={href} />
                <SortHeader label="Stream" sortKey="stream" tq={tq} href={href} />
                <SortHeader label="Fullness" sortKey="fullness" tq={tq} href={href} />
                <th scope="col">Issues</th>
                <th scope="col">Comments</th>
              </tr>
            </thead>
            <tbody>
              {records.map(r => {
                const issues = [
                  r.contamination !== "NONE" && { tone: r.contamination === "A_LOT" ? "red" : "yellow", text: CONTAMINATION_LABEL[r.contamination] },
                  r.maintenanceIssue && { tone: "red", text: `Maintenance: ${r.maintenanceNotes}` },
                  !r.serviceCompleted && { tone: "red", text: `Not serviced: ${r.serviceNotCompletedReason}` },
                ].filter(Boolean) as { tone: string; text: string }[];
                return (
                  <tr key={r.id} className={r.overflow ? "needs-attention" : undefined}>
                    <td className="col-check"><RowCheckbox id={r.id} label={`Select pickup at ${r.building}, ${shortDate(r.collectionDate)}`} /></td>
                    <td className="nowrap">
                      {/* Stretched over the whole row by records.css, so any click opens the record. */}
                      <a className="row-link" href={`/records/${r.id}?back=${encodeURIComponent(here)}`}>
                        {shortDate(r.collectionDate)}
                        <span className="sr-only">, view pickup at {r.building}</span>
                      </a>
                    </td>
                    <td>
                      <b>{r.building}</b>
                      <span className="cell-sub">{r.location}{r.binId && <> · <span className="mono">{r.binId}</span></>}</span>
                    </td>
                    <td>{r.driverName}</td>
                    <td className="nowrap">
                      {STREAM_LABEL[r.wasteStream] ?? r.wasteStream}
                      {r.containerSize && <span className="cell-sub">{r.containerSize}</span>}
                    </td>
                    <td className="nowrap"><span className="fullness-num">{r.fullnessPercent}%</span> <StatusChip fullnessPercent={r.fullnessPercent} /></td>
                    <td>
                      {r.overflow || issues.length ? (
                        <span className="issue-tags">
                          {r.overflow && <span className="issue-tag tone-red">Overflowing</span>}
                          {issues.map(i => <span key={i.text} className={`issue-tag tone-${i.tone}`}>{i.text}</span>)}
                        </span>
                      ) : <span className="cell-none">None</span>}
                      {photosByRecord.has(r.id) && (
                        <span className="record-thumbs">
                          {photosByRecord.get(r.id)!.map((id, i) => (
                            <a key={id} href={`/records/photo/${id}`} target="_blank" rel="noopener">
                              <img className="record-thumb" src={`/records/photo/${id}`} alt={`Overflow photo ${i + 1}`} loading="lazy" />
                            </a>
                          ))}
                        </span>
                      )}
                    </td>
                    <td className="cell-comments">{r.comments}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <div className="empty-state records-empty">
            <p><b>{filtered ? "No pickup records match." : "No pickup records yet."}</b></p>
            <p>{filtered ? "Try a different search or clear the filters." : "Pickups logged by drivers will show up here."}</p>
            {filtered && <a className="btn btn-secondary btn-small" href="/records">Clear search and filters</a>}
          </div>
        )}

        {total > 0 && <Pagination page={page} pageCount={pageCount} pageSize={tq.pageSize} href={href} />}
      </div>
    </main>
  );
}

function QuickSearch({ filter, tq }: { filter: Filter; tq: TableQuery }) {
  // Searching keeps the filters, sort and page size but starts over on page 1.
  const keep = new URLSearchParams(tableQuery(filter, { sort: tq.sort, dir: tq.dir, pageSize: tq.pageSize }));
  return (
    <form className="records-search" action="/records" method="get" role="search">
      {[...keep].map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <label htmlFor="records-q" className="sr-only">Search pickup records</label>
      <input id="records-q" type="search" name="q" defaultValue={tq.q ?? ""} maxLength={100}
        placeholder="Search building, bin, driver, comments…" />
      <button type="submit" className="btn btn-secondary">Search</button>
      {tq.q && <a className="records-search-clear" href={`/records${tableQuery(filter, { ...tq, q: undefined, page: 1 })}`}>Clear</a>}
    </form>
  );
}

function SortHeader({ label, sortKey, tq, href }: {
  label: string; sortKey: SortKey; tq: TableQuery; href: (t: Partial<TableQuery>) => string;
}) {
  const active = tq.sort === sortKey;
  const next = active ? (tq.dir === "asc" ? "desc" : "asc") : defaultDir(sortKey);
  return (
    <th scope="col" aria-sort={active ? (tq.dir === "asc" ? "ascending" : "descending") : undefined}>
      <a className={`sort-link${active ? " sort-active" : ""}`} href={href({ sort: sortKey, dir: next, page: 1 })}
        title={`Sort by ${label.toLowerCase()} (${next === "asc" ? "ascending" : "descending"})`}>
        {label}
        <span className="sort-icon" aria-hidden="true">{active ? (tq.dir === "asc" ? "▲" : "▼") : "↕"}</span>
      </a>
    </th>
  );
}

// 1 … 4 5 [6] 7 8 … 20
function pageWindow(page: number, pageCount: number) {
  const pages = new Set([1, pageCount]);
  for (let p = page - 2; p <= page + 2; p++) if (p >= 1 && p <= pageCount) pages.add(p);
  const sorted = [...pages].sort((a, b) => a - b);
  return sorted.flatMap((p, i) => (i > 0 && p - sorted[i - 1] > 1 ? ["gap" as const, p] : [p]));
}

function Pagination({ page, pageCount, pageSize, href }: {
  page: number; pageCount: number; pageSize: number; href: (t: Partial<TableQuery>) => string;
}) {
  return (
    <div className="pager">
      <nav className="pager-pages" aria-label="Pages">
        {page > 1
          ? <a className="pager-btn" href={href({ page: page - 1 })} rel="prev">‹ Prev</a>
          : <span className="pager-btn pager-disabled" aria-disabled="true">‹ Prev</span>}
        {pageWindow(page, pageCount).map((p, i) => p === "gap"
          ? <span key={`gap${i}`} className="pager-gap" aria-hidden="true">…</span>
          : <a key={p} className={`pager-btn${p === page ? " pager-current" : ""}`} href={href({ page: p })}
            aria-current={p === page ? "page" : undefined} aria-label={`Page ${p}`}>{p}</a>)}
        {page < pageCount
          ? <a className="pager-btn" href={href({ page: page + 1 })} rel="next">Next ›</a>
          : <span className="pager-btn pager-disabled" aria-disabled="true">Next ›</span>}
      </nav>
      <div className="pager-size">
        <span>Rows per page</span>
        {PAGE_SIZES.map(n => (
          <a key={n} className={`pager-btn${n === pageSize ? " pager-current" : ""}`} href={href({ pageSize: n, page: 1 })}
            aria-current={n === pageSize ? "true" : undefined}>{n}</a>
        ))}
      </div>
    </div>
  );
}
