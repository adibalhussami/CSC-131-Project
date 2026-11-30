import type { Prisma } from "@prisma/client";
import { requireFieldUser, type Session } from "@/lib/auth";
import { SERVICE_LEVELS } from "@/lib/catalog";
import { getLocations } from "@/lib/buildings";
import { db } from "@/lib/db";
import { CONTAINER_SIZES, CONTAMINATION_LEVELS, WASTE_STREAMS, statusOf } from "@/lib/records";
import { findBin } from "@/lib/bins";
import { parseDay, dayKey, shortDate } from "@/lib/time";
import QrScanner from "./QrScanner";
import PickupForm from "./PickupForm";
import "../../admin/admin.css";
import "./pickup.css";

export const metadata = { title: "Log a Pickup" };

const STREAM_LABEL: Record<string, string> = { LANDFILL: "Landfill", RECYCLING: "Recycling", ORGANICS: "Organics" };
const CONTAMINATION_LABEL: Record<string, string> = { NONE: "None", A_LITTLE: "A little", A_LOT: "A lot" };
const timeFmt = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hour: "numeric", minute: "2-digit" });

type SP = { saved?: string; submitted?: string; bin?: string; photosSkipped?: string };

// Pickups this person logged since midnight campus time. Drivers are matched by
// account; staff (who have no driver account) by the name stamped on the record.
function mineToday(session: Session, name: string): Prisma.PickupRecordWhereInput {
  const since = parseDay(dayKey(new Date()))!;
  return session.role === "DRIVER" && session.uid
    ? { driverId: session.uid, collectionDate: { gte: since } }
    : { driverId: null, driverName: name, collectionDate: { gte: since } };
}

export default async function NewRecordPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const session = await requireFieldUser(sp.bin ? `/records/new?bin=${encodeURIComponent(sp.bin)}` : "/records/new");
  const account = session.role === "DRIVER" && session.uid
    ? await db.user.findUnique({ where: { id: session.uid }, select: { displayName: true } })
    : null;
  const driverName = account?.displayName ?? session.name ?? session.username;
  const mine = mineToday(session, driverName);
  const savedId = Number(sp.saved);

  const [today, saved] = await Promise.all([
    db.pickupRecord.findMany({ where: mine, orderBy: { collectionDate: "desc" }, take: 20 }),
    Number.isInteger(savedId) && savedId > 0
      ? db.pickupRecord.findFirst({ where: { id: savedId, ...mine, collectionDate: undefined }, include: { _count: { select: { photos: true } }, tasks: { select: { id: true, title: true, priority: true } } } })
      : null,
  ]);

  const header = (
    <header className="pickup-header">
      <h1 className="page-title">Log a Pickup</h1>
      <p className="pickup-driver">Logging as <b>{driverName}</b>{session.role !== "DRIVER" && " (staff)"}</p>
    </header>
  );

  if (saved) {
    const skipped = Number(sp.photosSkipped) || 0;
    return (
      <main className="pickup-page">
        {header}
        <section className="card pickup-success" aria-labelledby="saved-title">
          <div className="pickup-success-mark" aria-hidden="true">✓</div>
          <h2 id="saved-title">Pickup logged</h2>
          <p className="pickup-success-where">
            <b>{saved.building}</b> · {saved.location}
            <span>{timeFmt.format(saved.collectionDate)}{saved.binId && <> · Bin {saved.binId}</>}</span>
          </p>
          <dl className="pickup-summary">
            <div><dt>Waste stream</dt><dd>{STREAM_LABEL[saved.wasteStream] ?? saved.wasteStream}</dd></div>
            <div><dt>Fullness</dt><dd className={`status-text-${statusOf(saved.fullnessPercent).toLowerCase()}`}>{saved.fullnessPercent}%</dd></div>
            <div><dt>Contamination</dt><dd>{CONTAMINATION_LABEL[saved.contamination] ?? saved.contamination}</dd></div>
            <div><dt>Overflow</dt><dd>{saved.overflow ? `Yes${saved._count.photos ? ` · ${saved._count.photos} photo${saved._count.photos === 1 ? "" : "s"}` : ""}` : "No"}</dd></div>
            <div><dt>Service completed</dt><dd>{saved.serviceCompleted ? "Yes" : `No: ${saved.serviceNotCompletedReason ?? ""}`}</dd></div>
            <div><dt>Maintenance</dt><dd>{saved.maintenanceIssue ? saved.maintenanceNotes ?? "Yes" : "None"}</dd></div>
            {saved.comments && <div className="pickup-summary-wide"><dt>Comments</dt><dd>{saved.comments}</dd></div>}
          </dl>
          {saved.tasks.length > 0 && (
            <div className="banner banner-info pickup-followups">
              <b>Flagged for follow-up.</b> The office will see {saved.tasks.length === 1 ? "this task" : "these tasks"}:
              <ul>{saved.tasks.map(t => <li key={t.id}>{t.title}{t.priority === "HIGH" && " (high priority)"}</li>)}</ul>
            </div>
          )}
          {skipped > 0 && (
            <p className="banner banner-error">
              {skipped} photo{skipped === 1 ? "" : "s"} couldn&apos;t be saved (too large or not an image). The pickup itself was logged.
            </p>
          )}
          <div className="pickup-success-actions">
            <QrScanner label="Scan next bin" />
            <a className="btn btn-secondary" href="/records/new">Log next bin by hand</a>
          </div>
        </section>
        <TodayList records={today} highlight={saved.id} />
      </main>
    );
  }

  // QR codes on the bins link here with ?bin=CODE.
  const bin = await findBin(sp.bin);
  const [lastPickup, locations] = await Promise.all([
    bin
      ? db.pickupRecord.findFirst({
        where: { OR: [{ binId: bin.code }, { location: bin.location, wasteStream: bin.wasteStream }] },
        orderBy: { collectionDate: "desc" },
      })
      : null,
    bin ? Promise.resolve([]) : getLocations(),
  ]);
  const schedule = bin ? SERVICE_LEVELS[bin.location]?.[bin.wasteStream] : undefined;

  const stepOne = bin ? (
    <div className="card bin-card">
      <div className="bin-card-head">
        <div>
          <div className="bin-card-code">{bin.code}</div>
          <h3 className="bin-card-title">{bin.building}</h3>
          <div className="bin-card-sub">{bin.location}</div>
        </div>
        <a className="btn btn-secondary btn-small" href="/records/new">Not this bin?</a>
      </div>
      <dl className="bin-card-facts">
        <div><dt>Waste stream</dt><dd>{STREAM_LABEL[bin.wasteStream]}</dd></div>
        <div><dt>Container</dt><dd>{bin.containerSize ?? "Not on file"}</dd></div>
        {schedule && <div><dt>Scheduled</dt><dd>{schedule.pickupsPerWeek}×/week</dd></div>}
        <div>
          <dt>Last pickup</dt>
          <dd>{lastPickup ? <>{shortDate(lastPickup.collectionDate)} · <span className={`status-text-${statusOf(lastPickup.fullnessPercent).toLowerCase()}`}>{lastPickup.fullnessPercent}% full</span></> : "None yet"}</dd>
        </div>
      </dl>
      {bin.notes && <p className="bin-card-notes">{bin.notes}</p>}
    </div>
  ) : (
    <div className="pickup-scan">
      <QrScanner />
      <p className="pickup-hint">Scanning fills in the location, stream and size. No QR code? Fill them in below.</p>
    </div>
  );

  return (
    <main className="pickup-page">
      {header}
      {sp.submitted && <p className="banner">Pickup logged. Scan the next bin when you&apos;re ready.</p>}
      {sp.bin && !bin && <p className="banner banner-error">Bin {sp.bin} isn&apos;t registered yet. Fill in the details by hand, and let a supervisor know.</p>}

      <PickupForm
        key={bin?.code ?? "manual"}
        binCode={bin?.code ?? null}
        needsSize={!bin?.containerSize}
        locations={locations.map(l => ({ value: l.location, label: `${l.building} — ${l.location}` }))}
        wasteStreams={WASTE_STREAMS.map(s => ({ value: s, label: STREAM_LABEL[s] ?? s }))}
        containerSizes={CONTAINER_SIZES}
        contaminationLevels={CONTAMINATION_LEVELS.map(c => ({ value: c, label: CONTAMINATION_LABEL[c] ?? c }))}
        initialBinId={bin ? undefined : sp.bin}
        stepOne={stepOne}
      />

      <TodayList records={today} />
    </main>
  );
}

function TodayList({ records, highlight }: {
  records: { id: number; collectionDate: Date; building: string; location: string; wasteStream: string; fullnessPercent: number; overflow: boolean; maintenanceIssue: boolean; serviceCompleted: boolean }[];
  highlight?: number;
}) {
  return (
    <section className="pickup-today" aria-labelledby="today-title">
      <h2 id="today-title">Your pickups today <span className="pickup-count">{records.length}</span></h2>
      {records.length === 0 ? (
        <p className="pickup-hint">Nothing logged yet today.</p>
      ) : (
        <ol className="pickup-today-list">
          {records.map(r => (
            <li key={r.id} className={r.id === highlight ? "is-new" : undefined}>
              <span className="pickup-today-time">{timeFmt.format(r.collectionDate)}</span>
              <span className="pickup-today-where"><b>{r.building}</b><small>{r.location} · {STREAM_LABEL[r.wasteStream] ?? r.wasteStream}</small></span>
              <span className="pickup-today-flags">
                <span className={`status-text-${statusOf(r.fullnessPercent).toLowerCase()}`}>{r.fullnessPercent}%</span>
                {r.overflow && <span className="pickup-flag">Overflow</span>}
                {!r.serviceCompleted && <span className="pickup-flag">Not serviced</span>}
                {r.maintenanceIssue && <span className="pickup-flag">Maintenance</span>}
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
