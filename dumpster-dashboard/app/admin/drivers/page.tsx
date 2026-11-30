import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { readNewPins } from "@/lib/drivers";
import { shortDate } from "@/lib/time";
import { createDriver, dismissNewPin, linkDriversToRecords, renameDriver, resetDriverPin, setDriverActive } from "../../actions";
import ConfirmButton from "../ConfirmButton";
import Flash from "../Flash";
import ListFilter from "../ListFilter";

export const metadata = { title: "Drivers · Admin Panel" };

const SAVED: Record<string, string> = {
  renamed: "Driver renamed. Their past pickups now show the new name.",
  deactivated: "Driver deactivated and signed out on every phone.",
  reactivated: "Driver reactivated. They can sign in with their existing PIN.",
};

export default async function AdminDriversPage({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string; linked?: string; q?: string }> }) {
  // The layout's check alone isn't enough: Next.js renders the page alongside the layout.
  await requireAdmin();
  const sp = await searchParams;
  const [drivers, newPins, unlinked] = await Promise.all([
    db.user.findMany({
      where: { role: "DRIVER" },
      orderBy: [{ active: "desc" }, { displayName: "asc" }],
      include: { _count: { select: { pickups: true } } },
    }),
    readNewPins(),
    db.pickupRecord.groupBy({ by: ["driverName"], where: { driverId: null }, _count: true }),
  ]);
  const [linkedRecords, createdDrivers] = (sp.linked ?? "").split(".").map(Number);
  const unlinkedRecords = unlinked.reduce((n, u) => n + u._count, 0);
  const now = new Date();
  const active = drivers.filter(d => d.active).length;
  const q = sp.q?.trim().slice(0, 100) ?? "";
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const linkedMessage = sp.linked !== undefined
    ? `Linked ${linkedRecords || 0} pickup record${linkedRecords === 1 ? "" : "s"} to driver accounts${createdDrivers ? ` and created ${createdDrivers} new driver account${createdDrivers === 1 ? "" : "s"}` : ""}.`
    : null;

  return (
    <section className="card admin-section-card" id="drivers">
      <div className="admin-card-head">
        <div>
          <h2>Drivers <span className="admin-count">{active} active{drivers.length > active ? ` · ${drivers.length - active} deactivated` : ""}</span></h2>
          <p className="settings-help">
            Each driver signs in on their phone with a username and 6-digit PIN, and stays signed in for 30 days.
            Their name is stamped on every pickup they log. Drivers can only use the pickup form, the campus map and their own settings.
          </p>
        </div>
      </div>

      {newPins.length > 0 && (
        <div className="pin-reveal" role="status">
          <div>
            <div className="pin-reveal-label">
              Give {newPins.length === 1 ? "these to the driver" : "each driver their own"}. PINs won&apos;t be shown again.
            </div>
            <div className="pin-reveal-list">
              {newPins.map(p => (
                <div className="pin-reveal-values" key={p.username}>
                  <span>Username <b>{p.username}</b></span>
                  <span>PIN <b className="pin-digits">{p.pin}</b></span>
                </div>
              ))}
            </div>
          </div>
          <form action={dismissNewPin}><button className="btn btn-small" type="submit">Done</button></form>
        </div>
      )}
      <Flash message={sp.error ? "Enter the driver's name (at least 2 characters)." : null} tone="error" clear={["error"]} />
      <Flash message={sp.saved ? SAVED[sp.saved] ?? SAVED.renamed : null} clear={["saved"]} />
      <Flash message={linkedMessage} clear={["linked"]} />

      <form action={createDriver} className="inline-form" id="add-driver">
        <input name="displayName" type="text" placeholder="Driver's full name" minLength={2} maxLength={60} required aria-label="Driver's full name" autoComplete="off" />
        <button className="btn" type="submit">Add Driver</button>
      </form>

      {unlinked.length > 0 && (
        <form action={linkDriversToRecords} className="admin-toolbar admin-callout">
          <p className="settings-help">
            {unlinkedRecords} pickup record{unlinkedRecords === 1 ? "" : "s"} name{unlinkedRecords === 1 ? "s" : ""} a driver without an
            account ({unlinked.slice(0, 6).map(u => u.driverName).join(", ")}{unlinked.length > 6 ? ", …" : ""}). Linking matches each
            name to the driver with that name, creating an account with a new PIN when there isn&apos;t one.
          </p>
          <button className="btn btn-secondary btn-small" type="submit">Link drivers to records</button>
        </form>
      )}

      {drivers.length > 0 && (
        <ListFilter tableId="drivers-table" total={drivers.length} noun={["driver", "drivers"]} initial={q}
          placeholder="Search by name or username"
          facets={[{ key: "status", label: "Status", options: [
            { value: "active", label: "Active" }, { value: "locked", label: "Locked" }, { value: "inactive", label: "Deactivated" },
          ] }]} />
      )}

      <div className="table-wrap">
        <table className="admin-table" id="drivers-table">
          <thead>
            <tr><th>Name</th><th>Username</th><th>Status</th><th>Last sign-in</th><th>Pickups</th><th><span className="sr-only">Actions</span></th></tr>
          </thead>
          <tbody>
            {drivers.map(d => {
              const locked = !!d.lockedUntil && d.lockedUntil > now;
              const status = !d.active ? "inactive" : locked ? "locked" : "active";
              const search = `${d.displayName ?? ""} ${d.username}`;
              const lockedMins = locked ? Math.ceil((d.lockedUntil!.getTime() - now.getTime()) / 60_000) : 0;
              return (
                <tr key={d.id} className={d.active ? "" : "row-muted"} data-search={search} data-status={status}
                  hidden={words.length > 0 && !words.every(w => search.toLowerCase().includes(w))}>
                  <td>{d.displayName}</td>
                  <td><code>{d.username}</code></td>
                  <td>
                    <span className={`admin-status admin-status-${status}`}>
                      {status === "inactive" ? "Deactivated" : status === "locked" ? `Locked · ${lockedMins} min` : "Active"}
                    </span>
                  </td>
                  <td>{d.lastLoginAt ? shortDate(d.lastLoginAt) : "Never"}</td>
                  <td>{d._count.pickups > 0 ? <a href={`/records?driverName=${encodeURIComponent(d.displayName ?? d.username)}`}>{d._count.pickups}</a> : 0}</td>
                  <td className="row-actions">
                    <details className="admin-rename">
                      <summary>Rename</summary>
                      <form action={renameDriver}>
                        <input type="hidden" name="id" value={d.id} />
                        <input name="displayName" type="text" defaultValue={d.displayName ?? ""} minLength={2} maxLength={60} required aria-label={`New name for ${d.username}`} />
                        <button className="btn btn-small" type="submit">Save</button>
                      </form>
                    </details>
                    <form action={resetDriverPin}>
                      <input type="hidden" name="id" value={d.id} />
                      <ConfirmButton label={locked ? "Unlock + new PIN" : "New PIN"} confirmLabel="Reset PIN" danger={false}
                        question={`Sign ${d.displayName ?? d.username} out and issue a new PIN?`} />
                    </form>
                    <form action={setDriverActive}>
                      <input type="hidden" name="id" value={d.id} />
                      <input type="hidden" name="active" value={d.active ? "false" : "true"} />
                      {d.active
                        ? <ConfirmButton label="Deactivate" question={`Deactivate ${d.displayName ?? d.username}?`} />
                        : <button className="btn btn-secondary btn-small" type="submit">Reactivate</button>}
                    </form>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {drivers.length === 0 && <p className="empty-state">No drivers yet. Add one above.</p>}
      <p className="settings-help" style={{ marginBottom: 0 }}>
        &ldquo;New PIN&rdquo; and &ldquo;Deactivate&rdquo; both sign the driver out on every phone right away.
      </p>
    </section>
  );
}
