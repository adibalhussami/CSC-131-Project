import { requireAdmin } from "@/lib/auth";
import { getLocations } from "@/lib/buildings";
import { db } from "@/lib/db";
import { startOfToday } from "@/lib/tasks";
import { shortDate } from "@/lib/time";

export const metadata = { title: "Overview · Admin Panel" };

// Sign-ins and other non-changes are left out of "recent changes".
const NOT_CHANGES = ["login.", "driver.login.", "logout", "password.change.failure"].map(p => ({ action: { startsWith: p } }));

const ago = (d: Date) => {
  const mins = Math.round((Date.now() - d.getTime()) / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} hr${hrs === 1 ? "" : "s"} ago`;
  return shortDate(d);
};

export default async function AdminOverview() {
  // The layout's check alone isn't enough: Next.js renders the page alongside the layout.
  await requireAdmin();
  const today = startOfToday();
  const [locations, bins, demoBins, activeDrivers, inactiveDrivers, lockedDrivers, openTasks, overdueTasks, lastPickup, changes] = await Promise.all([
    getLocations(),
    db.bin.count(),
    db.bin.count({ where: { isDemo: true } }),
    db.user.count({ where: { role: "DRIVER", active: true } }),
    db.user.count({ where: { role: "DRIVER", active: false } }),
    db.user.count({ where: { role: "DRIVER", active: true, lockedUntil: { gt: new Date() } } }),
    db.task.count({ where: { done: false } }),
    db.task.count({ where: { done: false, dueDate: { lt: today } } }),
    db.pickupRecord.findFirst({ orderBy: { collectionDate: "desc" }, select: { collectionDate: true, driverName: true, building: true } }),
    db.auditLog.findMany({ where: { NOT: NOT_CHANGES }, orderBy: { at: "desc" }, take: 6 }),
  ]);
  const buildings = new Set(locations.map(l => l.building)).size;
  const unmapped = locations.filter(l => !l.geo).length;

  const tiles = [
    { href: "/admin/buildings", label: "Buildings", value: buildings, sub: `${locations.length} collection point${locations.length === 1 ? "" : "s"}${unmapped ? ` · ${unmapped} not on map` : ""}` },
    { href: "/admin/bins", label: "Bins with QR codes", value: bins, sub: demoBins ? `${demoBins} demo` : "Registered bins" },
    { href: "/admin/drivers", label: "Active drivers", value: activeDrivers, sub: [inactiveDrivers && `${inactiveDrivers} deactivated`, lockedDrivers && `${lockedDrivers} locked out`].filter(Boolean).join(" · ") || "All accounts in good standing", warn: lockedDrivers > 0 },
    { href: "/tasks", label: "Open tasks", value: openTasks, sub: overdueTasks ? `${overdueTasks} overdue` : "None overdue", warn: overdueTasks > 0 },
  ];

  return (
    <div className="admin-overview">
      <section className="admin-section">
        <div className="admin-section-head">
          <div>
            <h2>Overview</h2>
            <p className="settings-help">The campus setup at a glance. Pick a card to manage it.</p>
          </div>
        </div>
        <div className="admin-tiles">
          {tiles.map(t => (
            <a key={t.label} href={t.href} className={`card admin-tile${t.warn ? " admin-tile-warn" : ""}`}>
              <span className="admin-tile-label">{t.label}</span>
              <span className="admin-tile-value">{t.value.toLocaleString()}</span>
              <span className="admin-tile-sub">{t.sub}</span>
            </a>
          ))}
        </div>
      </section>

      <div className="admin-overview-grid">
        <section className="card">
          <div className="admin-card-head">
            <h2>Recent changes</h2>
            <a href="/admin/audit">Full audit log &rarr;</a>
          </div>
          {changes.length === 0 ? <p className="empty-state">No admin changes recorded yet.</p> : (
            <ul className="admin-activity">
              {changes.map(c => (
                <li key={c.id}>
                  <span className="admin-activity-what"><code>{c.action}</code>{c.target && <> · {c.target}</>}</span>
                  <small>{c.actorName} · {ago(c.at)}</small>
                </li>
              ))}
            </ul>
          )}
          <p className="settings-help admin-last-data">
            Last pickup logged: {lastPickup ? <><b>{ago(lastPickup.collectionDate)}</b> by {lastPickup.driverName} at {lastPickup.building}</> : "none yet"}.
          </p>
        </section>

        <section className="card">
          <h2>Quick actions</h2>
          <ul className="admin-quick">
            <li><a href="/admin/bins#add-bin">Register a bin and print its QR code</a></li>
            <li><a href="/admin/drivers#add-driver">Add a driver</a></li>
            <li><a href="/admin/buildings#add-building">Add a collection point</a></li>
            <li><a href="/tasks">Add or review tasks</a></li>
            <li><a href="/admin/rates">Update cost per pickup</a></li>
            <li><a href="/records">Export pickup records</a></li>
          </ul>
        </section>
      </div>
    </div>
  );
}
