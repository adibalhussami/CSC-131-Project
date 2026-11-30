import type { ActiveLocation } from "@/lib/buildings";
import type { LocationOption } from "@/lib/catalog";
import { createBuilding, deleteBuilding, restoreBuilding } from "../actions";
import ConfirmButton from "./ConfirmButton";
import Flash from "./Flash";
import ListFilter from "./ListFilter";

const ERRORS: Record<string, string> = {
  name: "Enter a building name and a collection point name (2 to 60 characters each).",
  coords: "Enter both latitude and longitude as decimal degrees, or leave both blank.",
  exists: "That collection point name is already used. If it's a removed built-in one, restore it below.",
  confirm: "Confirm the delete first.",
  bins: "That collection point still has registered bins. Remove them under Bins first.",
};
const SAVED: Record<string, string> = { added: "Collection point added.", removed: "Collection point removed. Past pickups keep their location.", restored: "Collection point restored." };

export default function BuildingsSection({ locations, removed, binCounts, error, saved, q = "" }: {
  locations: ActiveLocation[]; removed: LocationOption[]; binCounts: Map<string, number>; error?: string; saved?: string; q?: string;
}) {
  const buildings = new Set(locations.map(l => l.building)).size;
  const search = (l: ActiveLocation) => `${l.location} ${l.building}`;
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  return (
    <section className="card admin-section-card" id="buildings">
      <div className="admin-card-head">
        <div>
          <h2>Buildings <span className="admin-count">{buildings} buildings · {locations.length} collection points</span></h2>
          <p className="settings-help">
            The collection points drivers can pick on the pickup form, and the buildings in every filter. Points with
            coordinates also show on the campus map. Removing one never deletes past pickup records.
          </p>
        </div>
      </div>
      <Flash message={saved ? SAVED[saved] : null} clear={["saved"]} />
      <Flash message={error ? ERRORS[error] ?? "Couldn't save that change." : null} tone="error" clear={["error"]} />

      <details className="admin-add" id="add-building" open={locations.length === 0 || (!!error && error !== "bins" && error !== "confirm")}>
        <summary>Add a collection point</summary>
        <form action={createBuilding} className="record-form admin-form-grid">
          <div>
            <label htmlFor="b-building">Building</label>
            <input id="b-building" name="building" type="text" required minLength={2} maxLength={60} placeholder="e.g. Placer Hall" />
          </div>
          <div>
            <label htmlFor="b-location">Collection point</label>
            <input id="b-location" name="location" type="text" required minLength={2} maxLength={60} placeholder="e.g. PLACER HALL NORTH" />
          </div>
          <div>
            <label htmlFor="b-lat">Latitude (optional)</label>
            <input id="b-lat" name="latitude" type="number" step="any" min={-90} max={90} placeholder="38.5605" />
          </div>
          <div>
            <label htmlFor="b-lng">Longitude (optional)</label>
            <input id="b-lng" name="longitude" type="number" step="any" min={-180} max={180} placeholder="-121.4240" />
          </div>
          <button className="btn" type="submit">Add Collection Point</button>
        </form>
      </details>

      {locations.length > 0 && (
        <ListFilter tableId="buildings-table" total={locations.length} noun={["collection point", "collection points"]} initial={q}
          placeholder="Search by building or collection point"
          facets={[
            { key: "kind", label: "Type", options: [{ value: "custom", label: "Custom" }, { value: "builtin", label: "Built-in" }] },
            { key: "map", label: "Map", options: [{ value: "yes", label: "On the map" }, { value: "no", label: "Not on the map" }] },
          ]} />
      )}

      <div className="table-wrap">
        <table className="admin-table" id="buildings-table">
          <thead>
            <tr><th>Collection point</th><th>Type</th><th>Bins</th><th><span className="sr-only">Actions</span></th></tr>
          </thead>
          <tbody>
            {locations.map(l => {
              const bins = binCounts.get(l.location) ?? 0;
              return (
                <tr key={l.location} data-search={search(l)} data-kind={l.custom ? "custom" : "builtin"} data-map={l.geo ? "yes" : "no"}
                  hidden={words.length > 0 && !words.every(w => search(l).toLowerCase().includes(w))}>
                  <td>{l.location}<span className="admin-sub">{l.building}{!l.geo && " · not on map"}</span></td>
                  <td><span className={l.custom ? "admin-tag" : "admin-tag admin-tag-muted"}>{l.custom ? "Custom" : "Built-in"}</span></td>
                  <td>{bins > 0 ? <a href={`/admin/bins?q=${encodeURIComponent(l.location)}`}>{bins}</a> : 0}</td>
                  <td>
                    <form action={deleteBuilding} className="admin-confirm-form">
                      <input type="hidden" name="location" value={l.location} />
                      <ConfirmButton label="Delete" question={`Remove ${l.location}?`} name="confirm" value="yes"
                        disabled={bins > 0} title={bins > 0 ? "Remove this point's bins first" : undefined} />
                    </form>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {locations.length === 0 && <p className="empty-state">No collection points. Add one above or restore a built-in one.</p>}

      {removed.length > 0 && (
        <div className="admin-restore">
          <p className="settings-help" style={{ margin: 0 }}>Removed built-in collection points ({removed.length}):</p>
          <ul>
            {removed.map(l => (
              <li key={l.location}>
                <form action={restoreBuilding}>
                  <input type="hidden" name="location" value={l.location} />
                  <span>{l.location}</span>
                  <button className="btn btn-secondary btn-small" type="submit">Restore</button>
                </form>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
