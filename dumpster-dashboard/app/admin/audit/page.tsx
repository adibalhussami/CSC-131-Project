import type { Prisma } from "@prisma/client";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { TZ } from "@/lib/time";

export const metadata = { title: "Audit Log · Admin Panel" };

const PAGE_SIZE = 50;
const fmt = new Intl.DateTimeFormat("en-US", { timeZone: TZ, dateStyle: "medium", timeStyle: "medium" });

type Search = { action?: string; actor?: string; page?: string };

// Read-only. Rows are written by lib/audit.ts and never edited here.
export default async function AuditLogPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireAdmin();
  const sp = await searchParams;
  const action = sp.action?.trim().slice(0, 100) || undefined;
  const actor = sp.actor?.trim().slice(0, 100) || undefined;
  const page = Math.max(1, Math.floor(Number(sp.page)) || 1);

  const where: Prisma.AuditLogWhereInput = {
    ...(action && { action: { startsWith: action } }),
    ...(actor && { actorName: { contains: actor, mode: "insensitive" } }),
  };
  const [total, rows, actions] = await Promise.all([
    db.auditLog.count({ where }),
    db.auditLog.findMany({ where, orderBy: [{ at: "desc" }, { id: "desc" }], skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE }),
    db.auditLog.findMany({ distinct: ["action"], select: { action: true }, orderBy: { action: "asc" } }),
  ]);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const href = (p: number) => {
    const q = new URLSearchParams();
    if (action) q.set("action", action);
    if (actor) q.set("actor", actor);
    if (p > 1) q.set("page", String(p));
    const s = q.toString();
    return `/admin/audit${s ? `?${s}` : ""}`;
  };

  return (
    <section className="card table-wrap" id="audit">
      <h2>Audit Log</h2>
      <p className="settings-help">
        Sign-ins (including failed attempts and lockouts), sign-outs, password changes and changes made through the API,
        newest first. Times are campus time.
      </p>
      <form className="records-search" action="/admin/audit" method="get" role="search">
        <label htmlFor="audit-action" className="sr-only">Action</label>
        <select id="audit-action" name="action" defaultValue={action ?? ""}>
          <option value="">All actions</option>
          {actions.map(a => <option key={a.action} value={a.action}>{a.action}</option>)}
        </select>
        <label htmlFor="audit-actor" className="sr-only">Actor</label>
        <input id="audit-actor" type="search" name="actor" defaultValue={actor ?? ""} maxLength={100} placeholder="Username…" />
        <button type="submit" className="btn btn-secondary">Filter</button>
        {(action || actor) && <a className="records-search-clear" href="/admin/audit">Clear</a>}
      </form>

      <p className="records-summary" aria-live="polite">
        {total ? <>Page <b>{Math.min(page, pages)}</b> of <b>{pages}</b> · <b>{total.toLocaleString()}</b> event{total === 1 ? "" : "s"}</> : "No events"}
      </p>

      {rows.length > 0 && (
        <table className="records-table">
          <thead>
            <tr><th>When</th><th>Action</th><th>Actor</th><th>Role</th><th>Target</th><th>Details</th><th>IP</th></tr>
          </thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.id}>
                <td>{fmt.format(r.at)}</td>
                <td><code>{r.action}</code></td>
                <td>{r.actorName}</td>
                <td>{r.role}</td>
                <td>{r.target ?? "—"}</td>
                <td>{r.detail == null ? "—" : <code>{JSON.stringify(r.detail)}</code>}</td>
                <td>{r.ip ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {pages > 1 && (
        <nav className="pager" aria-label="Pages">
          {page > 1
            ? <a className="pager-btn" href={href(page - 1)} rel="prev">‹ Newer</a>
            : <span className="pager-btn pager-disabled" aria-disabled="true">‹ Newer</span>}
          {page < pages
            ? <a className="pager-btn" href={href(page + 1)} rel="next">Older ›</a>
            : <span className="pager-btn pager-disabled" aria-disabled="true">Older ›</span>}
        </nav>
      )}
    </section>
  );
}
