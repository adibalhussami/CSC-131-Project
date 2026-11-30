import type { Prisma } from "@prisma/client";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { STREAM_LABEL, WASTE_STREAMS, type SearchParams } from "@/lib/records";
import QrCard, { QrToggle } from "./QrCard";
import "../records/records.css";

export const metadata = { title: "Bins & QR Codes" };

const binLabel = (b: { building: string; location: string; wasteStream: string }) => `${b.building} — ${b.location} · ${b.wasteStream}`;

type BinSort = "code" | "building";
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() || undefined;

// Read-only bin list for employees (to reprint a worn QR code). Admins add and
// remove bins in Admin Panel > Bins & QR Codes, so they're sent there.
export default async function BinsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const session = await requireUser();
  const sp = await searchParams;
  if (session.role === "ADMIN") {
    const q = new URLSearchParams(Object.entries(sp).flatMap(([k, v]) => (one(v) ? [[k, one(v)!]] : []))).toString();
    redirect(`/admin/bins${q ? `?${q}` : ""}`);
  }
  const q = one(sp.q)?.slice(0, 100);
  const sort: BinSort = one(sp.sort) === "building" ? "building" : "code";
  const dir: Prisma.SortOrder = one(sp.dir) === "desc" ? "desc" : "asc";

  const has = { contains: q ?? "", mode: "insensitive" as const };
  const streams = q ? WASTE_STREAMS.filter(s => s.toLowerCase().startsWith(q.toLowerCase())) : [];
  const where: Prisma.BinWhereInput = q
    ? { OR: [{ code: has }, { building: has }, { location: has }, { notes: has }, ...(streams.length ? [{ wasteStream: { in: streams } }] : [])] }
    : {};
  const orderBy: Prisma.BinOrderByWithRelationInput[] = sort === "building"
    ? [{ building: dir }, { location: dir }, { code: "asc" }]
    : [{ code: dir }];
  const created = one(sp.created);
  const [bins, total, createdBin] = await Promise.all([
    db.bin.findMany({ where, orderBy }),
    db.bin.count(),
    created ? db.bin.findUnique({ where: { code: created } }) : null,
  ]);

  const href = (s: BinSort, d: Prisma.SortOrder, query = q) => {
    const p = new URLSearchParams();
    if (query) p.set("q", query);
    if (s !== "code") p.set("sort", s);
    if (d !== "asc") p.set("dir", d);
    const qs = p.toString();
    return `/bins${qs ? `?${qs}` : ""}`;
  };
  const header = (label: string, s: BinSort) => {
    const active = sort === s;
    const next = active && dir === "asc" ? "desc" : "asc";
    return (
      <th scope="col" aria-sort={active ? (dir === "asc" ? "ascending" : "descending") : undefined}>
        <a className={`sort-link${active ? " sort-active" : ""}`} href={href(s, next)} title={`Sort by ${label.toLowerCase()}`}>
          {label}<span className="sort-icon" aria-hidden="true">{active ? (dir === "asc" ? "▲" : "▼") : "↕"}</span>
        </a>
      </th>
    );
  };

  return (
    <main className="records-page">
      <h1 className="page-title">Bins &amp; QR Codes</h1>
      <p className="page-intro">
        Every registered bin and its QR code. When a signed-in driver scans a code, the pickup form fills in the
        bin&apos;s location, ID, waste stream and container size. Ask an admin to add or remove bins.
      </p>
      {createdBin && <div className="card" style={{ marginBottom: 24 }}><QrCard code={createdBin.code} label={binLabel(createdBin)} /></div>}

      <div className="records-toolbar">
        <form className="records-search" action="/bins" method="get" role="search">
          {sort !== "code" && <input type="hidden" name="sort" value={sort} />}
          {dir !== "asc" && <input type="hidden" name="dir" value={dir} />}
          <label htmlFor="bins-q" className="sr-only">Search bins</label>
          <input id="bins-q" type="search" name="q" defaultValue={q ?? ""} maxLength={100} placeholder="Search bin ID, building, location…" />
          <button type="submit" className="btn btn-secondary">Search</button>
          {q && <a className="records-search-clear" href={href(sort, dir, "")}>Clear</a>}
        </form>
      </div>

      <div className="card table-wrap records-card">
        <div className="records-card-head">
          <p className="records-summary" aria-live="polite">
            {q
              ? <>Showing <b>{bins.length}</b> of <b>{total}</b> bin{total === 1 ? "" : "s"} matching &ldquo;{q}&rdquo;</>
              : <><b>{total}</b> registered bin{total === 1 ? "" : "s"}</>}
          </p>
        </div>
        {bins.length > 0 ? (
          <table className="records-table">
            <thead>
              <tr>
                {header("Bin ID", "code")}
                {header("Building", "building")}
                <th scope="col">Location</th><th scope="col">Stream</th><th scope="col">Size</th><th scope="col">Notes</th>
                <th scope="col">QR Code</th>
              </tr>
            </thead>
            <tbody>
              {bins.map(b => (
                <tr key={b.id}>
                  <td className="nowrap"><b className="mono">{b.code}</b></td>
                  <td>{b.building}</td>
                  <td>{b.location}</td>
                  <td className="nowrap">{STREAM_LABEL[b.wasteStream] ?? b.wasteStream}</td>
                  <td className="nowrap">{b.containerSize ?? <span className="cell-none">—</span>}</td>
                  <td>
                    {b.notes}{b.isDemo && <span className="demo-tag">demo</span>}
                    <a className="cell-sub" href={`/records?q=${encodeURIComponent(b.code)}`}>Pickups from this bin →</a>
                  </td>
                  <td><QrToggle code={b.code} label={binLabel(b)} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="empty-state records-empty">
            <p><b>{q ? "No bins match." : "No bins registered yet."}</b></p>
            <p>{q ? "Try a different bin ID or building." : "Ask an admin to register bins and print their QR codes."}</p>
            {q && <a className="btn btn-secondary btn-small" href="/bins">Clear search</a>}
          </div>
        )}
      </div>
    </main>
  );
}
