import type { Delta } from "@/lib/metrics";
import "./dashboard.css";

const ARROW = { up: "▲", down: "▼" } as const;
const WORD = { up: "Up", down: "Down", flat: "Unchanged" } as const;

// "▲ 12% vs prev. 30 days", colored by whether the change is good news.
// `vs` is null when there's no comparable period (e.g. "All time").
export default function DeltaBadge({ delta, vs }: { delta: Delta | null | undefined; vs: string | null }) {
  if (!vs) return null;
  if (!delta) return <div className="kpi-delta delta-none">No data for {vs}</div>;
  return (
    <div className={`kpi-delta delta-${delta.tone}`} title={`${WORD[delta.dir]} ${delta.dir === "flat" ? "" : delta.text} vs ${vs}`}>
      <span className="kpi-delta-change">
        {delta.dir !== "flat" && <><span aria-hidden="true">{ARROW[delta.dir]} </span><span className="sr-only">{WORD[delta.dir]} </span></>}
        {delta.dir === "flat" ? "No change" : delta.text}
      </span>
      <span className="kpi-delta-vs">vs {vs}</span>
    </div>
  );
}
