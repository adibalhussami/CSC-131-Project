import type { Bin } from "@prisma/client";
import type { ActiveLocation } from "@/lib/buildings";
import { CONTAINER_SIZES, WASTE_STREAMS } from "@/lib/records";
import { createBin, deleteBin } from "../actions";
import QrCard, { QrToggle } from "../bins/QrCard";
import ConfirmButton from "./ConfirmButton";
import Flash from "./Flash";
import ListFilter from "./ListFilter";

const ERRORS: Record<string, string> = {
  code: "Bin ID must be 2 to 30 letters, numbers, dots or dashes.",
  fields: "Choose a location and a waste stream.",
  exists: "That bin ID is already registered.",
};
const STREAM_LABEL: Record<string, string> = { LANDFILL: "Landfill", RECYCLING: "Recycling", ORGANICS: "Organics" };

export type BinSort = { sort: "code" | "building"; dir: "asc" | "desc" };

const binLabel = (b: Bin) => `${b.building} — ${b.location} · ${b.wasteStream}`;
export const binSearchText = (b: Bin) => [b.code, b.building, b.location, b.notes].filter(Boolean).join(" ");
const matches = (text: string, q: string) => q.toLowerCase().split(/\s+/).filter(Boolean).every(w => text.toLowerCase().includes(w));

function SortHeader({ label, col, current, q }: { label: string; col: BinSort["sort"]; current: BinSort; q: string }) {
  const active = current.sort === col;
  const dir = active && current.dir === "asc" ? "desc" : "asc";
  const params = new URLSearchParams({ sort: col, dir });
  if (q) params.set("q", q);
  return (
    <th aria-sort={active ? (current.dir === "asc" ? "ascending" : "descending") : undefined}>
      <a className="admin-sort" href={`/admin/bins?${params}`}>{label}{active && <span aria-hidden="true">{current.dir === "asc" ? " ↑" : " ↓"}</span>}</a>
    </th>
  );
}

export default function BinsSection({ bins, locations, error, created, deleted, q = "", sort }: {
  bins: Bin[]; locations: ActiveLocation[]; error?: string; created?: string; deleted?: string; q?: string; sort: BinSort;
}) {
  const createdBin = created ? bins.find(b => b.code === created) : undefined;
  const buildings = [...new Set(bins.map(b => b.building))].sort();
  return (
    <section className="card admin-section-card" id="bins">
      <div className="admin-card-head">
        <div>
          <h2>Bins &amp; QR Codes</h2>
          <p className="settings-help">
            Register a bin to print its QR code. Scanning it fills in the pickup form&apos;s location, waste stream and
            size. Removing a bin keeps its past pickups.
          </p>
        </div>
      </div>
      <Flash message={error ? ERRORS[error] ?? "Couldn't save that bin." : null} tone="error" clear={["error"]} />
      <Flash message={deleted ? `Bin ${deleted} removed. Its past pickups are kept.` : null} clear={["deleted"]} />
      {createdBin && (
        <div className="admin-created">
          <p className="banner">Bin {createdBin.code} added. Print its QR code and stick it on the bin:</p>
          <QrCard code={createdBin.code} label={binLabel(createdBin)} />
        </div>
      )}

      <details className="admin-add" id="add-bin" open={bins.length === 0 || !!error}>
        <summary>Register a bin</summary>
        <form action={createBin} className="record-form admin-form-grid">
          <div>
            <label htmlFor="bin-code">Bin ID</label>
            <input id="bin-code" name="code" type="text" required placeholder="e.g. CSUS-ALP-LF-01" pattern="[A-Za-z0-9._\-]{2,30}" autoCapitalize="characters" />
          </div>
          <div>
            <label htmlFor="bin-location">Location</label>
            <select id="bin-location" name="location" required defaultValue="">
              <option value="" disabled>Select a location&hellip;</option>
              {locations.map(l => <option key={l.location} value={l.location}>{l.building} — {l.location}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="bin-stream">Waste Stream</label>
            <select id="bin-stream" name="wasteStream" required>
              {WASTE_STREAMS.map(s => <option key={s} value={s}>{STREAM_LABEL[s] ?? s}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="bin-size">Container Size</label>
            <select id="bin-size" name="containerSize" defaultValue="">
              <option value="">Ask the driver each time</option>
              {CONTAINER_SIZES.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="bin-notes">Notes (optional)</label>
            <input id="bin-notes" name="notes" type="text" maxLength={200} placeholder="e.g. North entrance" />
          </div>
          <button className="btn" type="submit">Add Bin</button>
        </form>
      </details>

      {bins.length > 0 && (
        <ListFilter tableId="bins-table" total={bins.length} noun={["bin", "bins"]} initial={q}
          placeholder="Search by bin ID, building, location or notes"
          facets={[
            { key: "stream", label: "Stream", options: WASTE_STREAMS.map(s => ({ value: s, label: STREAM_LABEL[s] ?? s })) },
            { key: "building", label: "Building", options: buildings.map(b => ({ value: b, label: b })) },
          ]} />
      )}

      <div className="table-wrap">
        <table className="admin-table" id="bins-table">
          <thead>
            <tr>
              <SortHeader label="Bin" col="code" current={sort} q={q} />
              <SortHeader label="Location" col="building" current={sort} q={q} />
              <th>Stream / Size</th><th>QR</th><th><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {bins.map(b => (
              <tr key={b.id} data-search={binSearchText(b)} data-stream={b.wasteStream} data-building={b.building}
                hidden={!!q && !matches(binSearchText(b), q)}>
                <td><b>{b.code}</b>{b.isDemo && <span className="demo-tag">demo</span>}{b.notes && <span className="admin-sub">{b.notes}</span>}</td>
                <td>{b.location}<span className="admin-sub">{b.building}</span></td>
                <td>{STREAM_LABEL[b.wasteStream] ?? b.wasteStream}<span className="admin-sub">{b.containerSize ?? "Size asked each time"}</span></td>
                <td><QrToggle code={b.code} label={binLabel(b)} /></td>
                <td>
                  <form action={deleteBin} className="admin-confirm-form">
                    <input type="hidden" name="id" value={b.id} />
                    <ConfirmButton label="Delete" confirmLabel="Delete" question={`Delete bin ${b.code}?`} />
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {bins.length === 0 && <p className="empty-state">No bins registered yet. Register your first one above.</p>}
    </section>
  );
}
