"use client";

import { useEffect, useState } from "react";

// Instant search over a server-rendered table: rows carry their searchable
// text in data-search, and non-matching rows are hidden. The text is kept in
// ?q= so a reload or a shared link keeps the filter.
// `facets` add dropdowns that match a data-<key> attribute on each row exactly.
export default function ListFilter({ tableId, total, noun, initial = "", placeholder, facets = [] }: {
  tableId: string; total: number; noun: [string, string]; initial?: string; placeholder?: string;
  facets?: { key: string; label: string; options: { value: string; label: string }[] }[];
}) {
  const [q, setQ] = useState(initial);
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [shown, setShown] = useState(total);

  useEffect(() => {
    const table = document.getElementById(tableId);
    if (!table) return;
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    let n = 0;
    table.querySelectorAll<HTMLTableRowElement>("tbody tr[data-search]").forEach(row => {
      const text = row.dataset.search!.toLowerCase();
      const ok = words.every(w => text.includes(w))
        && Object.entries(picked).every(([k, v]) => !v || row.getAttribute(`data-${k}`) === v);
      row.hidden = !ok;
      if (ok) n++;
    });
    setShown(n);
    const url = new URL(location.href);
    if (q.trim()) url.searchParams.set("q", q.trim()); else url.searchParams.delete("q");
    history.replaceState(history.state, "", `${url.pathname}${url.search}${url.hash}`);
  }, [q, picked, tableId, total]);

  const filtered = shown !== total;
  return (
    <div className="list-filter" role="search">
      <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={placeholder ?? `Search ${noun[1]}…`}
        aria-label={placeholder ?? `Search ${noun[1]}`} aria-controls={tableId} />
      {facets.map(f => (
        <select key={f.key} value={picked[f.key] ?? ""} onChange={e => setPicked(p => ({ ...p, [f.key]: e.target.value }))}
          aria-label={f.label} aria-controls={tableId}>
          <option value="">{f.label}: all</option>
          {f.options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      ))}
      <span className="list-filter-count" aria-live="polite">
        {filtered ? `${shown} of ${total} ${total === 1 ? noun[0] : noun[1]}` : `${total} ${total === 1 ? noun[0] : noun[1]}`}
      </span>
      {filtered && <button type="button" className="btn btn-small btn-secondary" onClick={() => { setQ(""); setPicked({}); }}>Clear</button>}
      {filtered && shown === 0 && <p className="list-filter-empty">No {noun[1]} match. Try a different search.</p>}
    </div>
  );
}
