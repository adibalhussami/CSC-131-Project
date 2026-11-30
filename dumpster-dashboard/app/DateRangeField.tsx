"use client";

import { useEffect, useRef, useState } from "react";

type Preset = { id: string; label: string; from?: string; to?: string };

// One "Dates" dropdown in the filter bar: pick a preset and the page updates
// right away; pick "Custom dates…" to type a start and end date, then Apply.
// Sends the same from/to (and range=all) URL params the pages already read.
export default function DateRangeField({ presets, current, from, to, today, allNeedsFlag }: {
  presets: Preset[];
  current: string; // a preset id, or "custom"
  from?: string;
  to?: string;
  today: string;
  allNeedsFlag: boolean; // pages with a default range need range=all for "All time"
}) {
  const [choice, setChoice] = useState(current);
  const submitNext = useRef(false);
  const wrap = useRef<HTMLDivElement>(null);
  const preset = presets.find(p => p.id === choice);

  // Submit after React has rendered the hidden inputs for the new preset.
  useEffect(() => {
    if (!submitNext.current) return;
    submitNext.current = false;
    wrap.current?.closest("form")?.requestSubmit();
  }, [choice]);

  return (
    <div className="date-range" ref={wrap}>
      <label htmlFor="date-range">Dates</label>
      <div className="date-range-controls">
        <select id="date-range" value={choice} onChange={e => {
          const v = e.target.value;
          submitNext.current = v !== "custom";
          setChoice(v);
        }}>
          {presets.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
          <option value="custom">Custom dates…</option>
        </select>
        {choice === "custom" ? (
          <>
            <input name="from" type="date" max={today} defaultValue={from ?? ""} aria-label="Start date" required />
            <span className="date-range-sep" aria-hidden="true">to</span>
            <input name="to" type="date" max={today} defaultValue={to ?? today} aria-label="End date" required />
          </>
        ) : preset?.from ? (
          <>
            <input type="hidden" name="from" value={preset.from} />
            <input type="hidden" name="to" value={preset.to} />
          </>
        ) : (
          allNeedsFlag && <input type="hidden" name="range" value="all" />
        )}
      </div>
    </div>
  );
}
