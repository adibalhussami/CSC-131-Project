import { requireUser } from "@/lib/auth";
import { getLocations } from "@/lib/buildings";
import { db } from "@/lib/db";
import { searchRecordsPage, type SearchParams } from "@/lib/records";
import { shortDate } from "@/lib/time";
import SearchBox from "../SearchBox";
import StatusChip from "../StatusChip";
import "../records/records.css";

export const metadata = { title: "Search" };

const LIMIT = 25;
const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const enc = encodeURIComponent;

export default async function SearchPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const session = await requireUser();
  const raw = (await searchParams).q;
  const q = (Array.isArray(raw) ? raw[0] : raw)?.trim().slice(0, 100) ?? "";
  const isAdmin = session.role === "ADMIN";

  const has = { contains: q, mode: "insensitive" as const };
  const results = q ? await Promise.all([
    getLocations().then(ls => ls.filter(l => `${l.building} ${l.location}`.toLowerCase().includes(q.toLowerCase())).slice(0, LIMIT)),
    db.bin.findMany({
      where: { OR: [{ code: has }, { building: has }, { location: has }, { notes: has }] },
      orderBy: { code: "asc" }, take: LIMIT,
    }),
    searchRecordsPage({}, { q, sort: "date", dir: "desc", page: 1, pageSize: LIMIT }),
    isAdmin
      ? db.user.findMany({
        where: { OR: [{ displayName: has }, { username: has }] },
        select: { id: true, username: true, displayName: true, role: true, active: true },
        orderBy: { username: "asc" }, take: LIMIT,
      })
      : Promise.resolve([]),
    db.task.findMany({
      where: { OR: [{ title: has }, { notes: has }] },
      orderBy: [{ done: "asc" }, { dueDate: "asc" }], take: LIMIT,
    }),
    db.invoice.findMany({
      where: { OR: [{ invoiceNumber: has }, { vendor: has }, { notes: has }] },
      orderBy: { invoiceDate: "desc" }, take: LIMIT,
    }),
  ]) : null;

  const [locations, bins, pickups, users, tasks, invoices] = results ?? [[], [], { records: [], total: 0 }, [], [], []];
  const records = pickups.records;
  const total = locations.length + bins.length + pickups.total + users.length + tasks.length + invoices.length;

  return (
    <main className="search-page">
      <h1 className="page-title">Search</h1>
      <SearchBox defaultValue={q} className="search-box search-box-large" />

      {!q ? (
        <p className="page-intro search-help">
          Search buildings, bins, pickups, tasks and invoices{isAdmin ? ", and people" : ""}. Tip: press <kbd>/</kbd> on any page to jump to the search box.
        </p>
      ) : total === 0 ? (
        <div className="empty-state records-empty">
          <p><b>No results for &ldquo;{q}&rdquo;.</b></p>
          <p>Check the spelling, or try a building name, bin ID, driver or invoice number.</p>
        </div>
      ) : (
        <>
          <p className="search-summary">{total} result{total === 1 ? "" : "s"} for &ldquo;{q}&rdquo;</p>
          <div className="search-groups">
            {locations.length > 0 && (
              <Group title="Buildings">
                {locations.map(l => (
                  <li key={l.location}>
                    <b>{l.building}</b> <span className="search-sub">{l.location}</span>
                    <span className="search-links">
                      <a href={`/map?building=${enc(l.building)}`}>Map</a>
                      <a href={`/records?building=${enc(l.building)}`}>Records</a>
                    </span>
                  </li>
                ))}
              </Group>
            )}
            {bins.length > 0 && (
              <Group title={`Bins (${bins.length}${bins.length === LIMIT ? "+" : ""})`} more={{ href: `/bins?q=${enc(q)}`, label: "View in bin list" }}>
                {bins.map(b => (
                  <li key={b.id}>
                    <a href={`/bins?q=${enc(b.code)}`}><b>{b.code}</b></a> <span className="search-sub">{b.building}, {b.location} · {b.wasteStream}</span>
                    {b.notes && <span className="search-note">{b.notes}</span>}
                  </li>
                ))}
              </Group>
            )}
            {records.length > 0 && (
              <Group
                title={pickups.total > LIMIT ? `Pickups (latest ${LIMIT} of ${pickups.total.toLocaleString("en-US")})` : `Pickups (${pickups.total})`}
                more={{ href: `/records?q=${enc(q)}`, label: "Open in Pickup Records" }}
              >
                {records.map(r => (
                  <li key={r.id}>
                    <a href={`/records/${r.id}?back=${enc(`/records?q=${enc(q)}`)}`}><b>{r.building}</b></a>{" "}
                    <span className="search-sub">{r.location} · {r.wasteStream} · {shortDate(r.collectionDate)} · {r.driverName}</span>{" "}
                    <StatusChip fullnessPercent={r.fullnessPercent} />
                    {r.comments && <span className="search-note">&ldquo;{r.comments}&rdquo;</span>}
                  </li>
                ))}
              </Group>
            )}
            {users.length > 0 && (
              <Group title="People" more={{ href: "/admin/drivers", label: "Manage in Admin Panel" }}>
                {users.map(u => (
                  <li key={u.id}>
                    <b>{u.displayName || u.username}</b>{" "}
                    <span className="search-sub">{u.username} · {u.role.toLowerCase()}{u.active ? "" : " · inactive"}</span>
                  </li>
                ))}
              </Group>
            )}
            {tasks.length > 0 && (
              <Group title="Tasks" more={{ href: "/tasks", label: "All tasks" }}>
                {tasks.map(t => (
                  <li key={t.id}>
                    <a href="/tasks"><b>{t.title}</b></a>{" "}
                    <span className="search-sub">
                      {t.done ? "Done" : t.dueDate ? `Due ${shortDate(t.dueDate)}` : "Open"}{t.building ? ` · ${t.building}` : ""}
                    </span>
                    {t.notes && <span className="search-note">{t.notes}</span>}
                  </li>
                ))}
              </Group>
            )}
            {invoices.length > 0 && (
              <Group title="Invoices" more={{ href: "/cost", label: "Cost page" }}>
                {invoices.map(i => (
                  <li key={i.id}>
                    <a href="/cost"><b>{i.invoiceNumber ? `#${i.invoiceNumber}` : "Invoice"}</b></a>{" "}
                    <span className="search-sub">{[i.vendor, shortDate(i.invoiceDate), money.format(i.amountUsd), i.building].filter(Boolean).join(" · ")}</span>
                    {i.notes && <span className="search-note">{i.notes}</span>}
                  </li>
                ))}
              </Group>
            )}
          </div>
        </>
      )}
    </main>
  );
}

function Group({ title, more, children }: { title: string; more?: { href: string; label: string }; children: React.ReactNode }) {
  return (
    <section className="card search-group">
      <div className="search-group-head">
        <h2>{title}</h2>
        {more && <a href={more.href}>{more.label} →</a>}
      </div>
      <ul className="search-results">{children}</ul>
    </section>
  );
}
