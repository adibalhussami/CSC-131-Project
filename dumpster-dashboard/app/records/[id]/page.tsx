import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { findLocation } from "@/lib/buildings";
import { db } from "@/lib/db";
import { CONTAMINATION_LABEL, STREAM_LABEL, type SearchParams } from "@/lib/records";
import { TZ, shortDate } from "@/lib/time";
import StatusChip from "../../StatusChip";
import { deleteRecords } from "../actions";
import "../records.css";

export const metadata = { title: "Pickup Record" };

const longFmt = new Intl.DateTimeFormat("en-US", {
  timeZone: TZ, weekday: "long", month: "long", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit",
});
const enc = encodeURIComponent;

export default async function RecordPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<SearchParams>;
}) {
  await requireUser();
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const rawBack = (await searchParams).back;
  const back = typeof rawBack === "string" && /^\/records(\?|$)/.test(rawBack) ? rawBack : "/records";

  const r = await db.pickupRecord.findUnique({
    where: { id },
    include: {
      photos: { select: { id: true }, orderBy: { id: "asc" } },
      driver: { select: { username: true, displayName: true, active: true } },
    },
  });
  if (!r) notFound();
  // A task that later reports were merged into points at the newest pickup, so
  // also match this pickup's marker in its notes (see lib/autoTasks.ts).
  const followUps = await db.task.findMany({
    where: { OR: [{ recordId: r.id }, { notes: { contains: `[pickup #${r.id}]` } }] },
    select: { id: true, title: true, done: true, priority: true, autoRule: true },
    orderBy: { id: "asc" },
  });
  const [bin, place, nearby] = await Promise.all([
    r.binId ? db.bin.findUnique({ where: { code: r.binId } }) : null,
    findLocation(r.location),
    db.pickupRecord.findMany({
      where: { location: r.location, id: { not: r.id } },
      orderBy: { collectionDate: "desc" },
      take: 5,
      select: { id: true, collectionDate: true, wasteStream: true, fullnessPercent: true, driverName: true },
    }),
  ]);
  const geo = place?.geo;
  const recordHref = (rid: number) => `/records/${rid}?back=${enc(back)}`;

  return (
    <main className="record-detail">
      <a className="record-back" href={back}>← Back to Pickup Records</a>
      <div className="record-head">
        <div>
          <p className="record-eyebrow">Pickup #{r.id}{r.isDemo && <span className="demo-tag">demo</span>}</p>
          <h1 className="page-title">{r.building}</h1>
          <p className="record-when">{r.location} · {longFmt.format(r.collectionDate)}</p>
        </div>
        <div className="record-head-status">
          <span className="record-fullness">{r.fullnessPercent}%</span>
          <StatusChip fullnessPercent={r.fullnessPercent} />
        </div>
      </div>

      <div className="record-grid">
        <section className="card record-section">
          <h2>Pickup</h2>
          <dl className="record-facts">
            <dt>Collected</dt><dd>{longFmt.format(r.collectionDate)}</dd>
            <dt>Building</dt><dd>{r.building}</dd>
            <dt>Collection point</dt><dd>{r.location}</dd>
            <dt>Bin</dt>
            <dd>
              {r.binId
                ? bin
                  ? <a href={`/bins?q=${enc(r.binId)}`} className="mono">{r.binId}</a>
                  : <><span className="mono">{r.binId}</span> <span className="cell-sub">No longer registered</span></>
                : <span className="cell-none">Not scanned</span>}
            </dd>
            <dt>Driver</dt>
            <dd>
              {r.driverName}
              {r.driver
                ? <span className="cell-sub">Account: {r.driver.username}{r.driver.active ? "" : " (inactive)"}</span>
                : <span className="cell-sub">Not linked to a driver account</span>}
            </dd>
            <dt>Map</dt>
            <dd className="record-links">
              <a href={`/map?building=${enc(r.building)}`}>Show on campus map</a>
              {geo && (
                <a href={`https://www.google.com/maps/search/?api=1&query=${geo.lat},${geo.lng}`} target="_blank" rel="noopener noreferrer">
                  Open in Google Maps
                </a>
              )}
            </dd>
          </dl>
        </section>

        <section className="card record-section">
          <h2>Survey answers</h2>
          <dl className="record-facts">
            <dt>Waste stream</dt><dd>{STREAM_LABEL[r.wasteStream] ?? r.wasteStream}</dd>
            <dt>Container size</dt><dd>{r.containerSize ?? <span className="cell-none">Not recorded</span>}</dd>
            <dt>Fullness</dt><dd>{r.fullnessPercent}% <StatusChip fullnessPercent={r.fullnessPercent} /></dd>
            <dt>Overflowing</dt><dd>{r.overflow ? <span className="issue-tag tone-red">Yes</span> : "No"}</dd>
            <dt>Contamination</dt>
            <dd>
              {r.contamination === "NONE" ? "None"
                : <span className={`issue-tag tone-${r.contamination === "A_LOT" ? "red" : "yellow"}`}>{CONTAMINATION_LABEL[r.contamination]}</span>}
            </dd>
            <dt>Serviced</dt>
            <dd>
              {r.serviceCompleted ? "Yes" : <><span className="issue-tag tone-red">Not serviced</span>{r.serviceNotCompletedReason && <span className="cell-sub">{r.serviceNotCompletedReason}</span>}</>}
            </dd>
            <dt>Maintenance</dt>
            <dd>
              {r.maintenanceIssue ? <><span className="issue-tag tone-red">Needs maintenance</span>{r.maintenanceNotes && <span className="cell-sub">{r.maintenanceNotes}</span>}</> : "No issues"}
            </dd>
            <dt>Comments</dt><dd className="record-comments">{r.comments || <span className="cell-none">None</span>}</dd>
          </dl>
        </section>
      </div>

      {r.photos.length > 0 && (
        <section className="card record-section">
          <h2>Overflow photos <span className="record-count">{r.photos.length}</span></h2>
          <div className="record-photos">
            {r.photos.map((p, i) => (
              <a key={p.id} href={`/records/photo/${p.id}`} target="_blank" rel="noopener">
                <img src={`/records/photo/${p.id}`} alt={`Overflow photo ${i + 1} of ${r.photos.length}`} loading="lazy" />
              </a>
            ))}
          </div>
        </section>
      )}

      <section className="card record-section">
        <h2>Follow-up tasks <span className="record-count">{followUps.length}</span></h2>
        {followUps.length ? (
          <ul className="record-followups">
            {followUps.map(t => (
              <li key={t.id}>
                <a href={`/tasks?status=all`}>{t.title}</a>
                <span className="cell-sub">
                  {t.done ? "Done" : "Open"}{t.priority === "HIGH" && " · High priority"}{t.autoRule && " · Created automatically"}
                </span>
              </li>
            ))}
          </ul>
        ) : <p className="empty-state compact">Nothing in this pickup needed a follow-up task.</p>}
      </section>

      <section className="card record-section">
        <h2>Earlier pickups at {r.location}</h2>
        {nearby.length ? (
          <ul className="record-nearby">
            {nearby.map(n => (
              <li key={n.id}>
                <a href={recordHref(n.id)}>{shortDate(n.collectionDate)}</a>
                <span className="cell-sub">{STREAM_LABEL[n.wasteStream] ?? n.wasteStream} · {n.driverName}</span>
                <span className="record-nearby-status">{n.fullnessPercent}% <StatusChip fullnessPercent={n.fullnessPercent} /></span>
              </li>
            ))}
          </ul>
        ) : <p className="empty-state">No other pickups logged here.</p>}
        <a className="record-more" href={`/records?q=${enc(r.location)}`}>All pickups at this collection point →</a>
      </section>

      <section className="card record-section record-danger">
        <h2>Delete record</h2>
        <p className="cell-sub">Removes this pickup and its photos from every report. This can&apos;t be undone.</p>
        <form action={deleteRecords} className="bulk-bar bulk-bar-active">
          <input type="hidden" name="ids" value={r.id} />
          <input type="hidden" name="returnTo" value={back} />
          <label className="bulk-confirm">
            <input type="checkbox" name="confirm" value="yes" required />
            Yes, permanently delete pickup #{r.id}
          </label>
          <button type="submit" className="btn btn-small btn-danger">Delete record</button>
        </form>
      </section>
    </main>
  );
}
