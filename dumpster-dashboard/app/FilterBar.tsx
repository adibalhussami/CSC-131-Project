import { getBuildingNames } from "@/lib/buildings";
import { datePresets, describeRange, rangeDates } from "@/lib/metrics";
import DateRangeField from "./DateRangeField";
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
  const preset = presets.find(p => p.from === filter.from && p.to === filter.to);
  const spanDays = filter.from && filter.to
    ? Math.round((new Date(`${filter.to}T12:00:00Z`).getTime() - new Date(`${filter.from}T12:00:00Z`).getTime()) / DAY_MS) + 1
    : null;
  // Presets show their actual dates ("Last 30 days · Oct 31 – Nov 29, 2026");
  // custom ranges show how many days they cover.
  const exactDates = preset?.from && filter.from && filter.to ? rangeDates(filter) : null;
  // Default view: no building/driver/stream and the page's default date range.
  const atDefaultRange = defaultDays
    ? filter.from === dayKey(addDays(parseDay(today)!, -(defaultDays - 1))) && filter.to === today
    : allTime;
  const filtered = !!(filter.building || filter.driverName || filter.wasteStream) || !atDefaultRange;

  return (
    <div className="filter-wrap">
      <form className="filter-bar" action={action} method="get">
        <DateRangeField presets={presets.map(({ id, label, from, to }) => ({ id, label, from, to }))}
          current={allTime ? "all" : preset?.id ?? "custom"} from={filter.from} to={filter.to} today={today}
          allNeedsFlag={!!defaultDays} />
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
        {Object.entries(keep).filter(([k]) => !FORM_FIELDS.has(k)).map(([k, v]) => v && <input key={k} type="hidden" name={k} value={v} />)}
        <button type="submit">Apply</button>
      </form>
      <p className="filter-range" aria-live="polite">
        Showing <b>{allTime ? "All time" : describeRange(filter, today)}</b>
        {exactDates && preset?.id !== "today" && <span className="filter-range-days"> · {exactDates}</span>}
        {!preset && spanDays && spanDays > 1 && <span className="filter-range-days"> · {spanDays.toLocaleString("en-US")} days</span>}
        {filtered && <> · <a href={action}>Reset filters</a></>}
      </p>
    </div>
  );
}
