import { getBuildingNames } from "@/lib/buildings";
import { datePresets, describeRange } from "@/lib/metrics";
import { WASTE_STREAMS, type Filter } from "@/lib/records";
import { addDays, dayKey, parseDay } from "@/lib/time";
import "./dashboard.css";

const STREAM_LABEL: Record<string, string> = { LANDFILL: "Landfill", RECYCLING: "Recycling", ORGANICS: "Organics" };
const DAY_MS = 86_400_000;
// Set by the form itself (or deliberately reset), so never carried as hidden inputs.
const FORM_FIELDS = new Set(["building", "driverName", "wasteStream", "from", "to", "range", "page"]);

type Props = {
  action: string;
  filter: Filter;
  drivers: string[];
  // Set on pages that fall back to the last N days when no dates are given;
  // "All time" then has to say so explicitly (?range=all).
  defaultDays?: number;
  // Other page params to carry through the form and the preset links, e.g. the
  // records table's q/sort/dir/pageSize or the cost page's compare picks.
  // Don't pass `page`: changing filters should start back at page 1.
  keep?: Record<string, string | undefined>;
};

// Plain GET form, so filters live in the URL just like the Spring version.
// Fetches the building list itself so callers only pass filters and drivers.
export default async function FilterBar({ action, filter, drivers, defaultDays, keep = {} }: Props) {
  const names = await getBuildingNames();
  // Keep a removed building selectable while it is the active filter.
  const buildings = filter.building && !names.includes(filter.building) ? [...names, filter.building] : names;
  const today = dayKey(new Date());
  const presets = datePresets(today);
  const allTime = !filter.from && !filter.to;
  const carry = [...Object.entries(keep).filter(([k]) => !FORM_FIELDS.has(k)), ...Object.entries({ building: filter.building, driverName: filter.driverName, wasteStream: filter.wasteStream })]
    .filter((e): e is [string, string] => !!e[1]);

  const presetHref = (from?: string, to?: string) => {
    const q = new URLSearchParams(carry);
    if (from) q.set("from", from);
    if (to) q.set("to", to);
    if (!from && !to && defaultDays) q.set("range", "all");
    return `${action}?${q}`;
  };
  const spanDays = filter.from && filter.to
    ? Math.round((new Date(`${filter.to}T12:00:00Z`).getTime() - new Date(`${filter.from}T12:00:00Z`).getTime()) / DAY_MS) + 1
    : null;
  // Default view: no building/driver/stream and the page's default date range.
  const atDefaultRange = defaultDays
    ? filter.from === dayKey(addDays(parseDay(today)!, -(defaultDays - 1))) && filter.to === today
    : allTime;
  const filtered = !!(filter.building || filter.driverName || filter.wasteStream) || !atDefaultRange;

  return (
    <div className="filter-wrap">
      <div className="filter-presets">
        <nav className="segmented" aria-label="Date range">
          {presets.map(p => {
            const active = p.from === filter.from && p.to === filter.to;
            return (
              <a key={p.id} href={presetHref(p.from, p.to)} className={active ? "active" : undefined} aria-current={active ? "true" : undefined}>
                {p.label}
              </a>
            );
          })}
        </nav>
        <p className="filter-range" aria-live="polite">
          Showing <b>{allTime ? "All time" : describeRange(filter, today)}</b>
          {spanDays && spanDays > 1 && <span className="filter-range-days"> · {spanDays.toLocaleString("en-US")} days</span>}
          {filtered && <> · <a href={action}>Reset filters</a></>}
        </p>
      </div>
      <form className="filter-bar" action={action} method="get">
        <div>
          <label htmlFor="building">Building</label>
          <select id="building" name="building" defaultValue={filter.building ?? ""}>
            <option value="">All buildings</option>
            {buildings.map(b => <option key={b} value={b}>{b}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="driverName">Driver</label>
          <select id="driverName" name="driverName" defaultValue={filter.driverName ?? ""}>
            <option value="">All drivers</option>
            {drivers.map(d => <option key={d} value={d}>{d}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="wasteStream">Waste Stream</label>
          <select id="wasteStream" name="wasteStream" defaultValue={filter.wasteStream ?? ""}>
            <option value="">All streams</option>
            {WASTE_STREAMS.map(s => <option key={s} value={s}>{STREAM_LABEL[s] ?? s}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="from">From</label>
          <input id="from" name="from" type="date" max={today} defaultValue={filter.from ?? ""} />
        </div>
        <div>
          <label htmlFor="to">To</label>
          <input id="to" name="to" type="date" defaultValue={filter.to ?? ""} />
        </div>
        {/* Leaving both dates blank keeps "All time" instead of snapping back to the default range. */}
        {defaultDays && allTime && <input type="hidden" name="range" value="all" />}
        {Object.entries(keep).filter(([k]) => !FORM_FIELDS.has(k)).map(([k, v]) => v && <input key={k} type="hidden" name={k} value={v} />)}
        <button type="submit">Apply</button>
      </form>
    </div>
  );
}
