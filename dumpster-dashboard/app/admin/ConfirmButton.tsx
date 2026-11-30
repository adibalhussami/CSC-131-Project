"use client";

import { useEffect, useRef, useState } from "react";

// Two-step destructive button for use inside a <form>: the first click asks
// "Delete X?" in place, the second submits. Replaces window.confirm(), which
// looks out of place and is blocked in some embedded browsers.
// `name`/`value` are sent with the submit (e.g. confirm=yes).
export default function ConfirmButton({ label, confirmLabel, question, name, value, disabled, title, danger = true }: {
  label: string; confirmLabel?: string; question?: string; name?: string; value?: string;
  disabled?: boolean; title?: string; danger?: boolean;
}) {
  const [asking, setAsking] = useState(false);
  const yes = useRef<HTMLButtonElement>(null);
  const wrap = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!asking) return;
    yes.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setAsking(false); };
    const onDown = (e: PointerEvent) => { if (!wrap.current?.contains(e.target as Node)) setAsking(false); };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("pointerdown", onDown); };
  }, [asking]);

  if (!asking) {
    return (
      <button type="button" className={`btn btn-small ${danger ? "btn-danger" : "btn-secondary"}`} disabled={disabled} title={title}
        onClick={() => setAsking(true)}>{label}</button>
    );
  }
  return (
    <span className="confirm-inline" ref={wrap} role="group" aria-label={question ?? `${label}?`}>
      {question && <span className="confirm-question">{question}</span>}
      <button ref={yes} type="submit" name={name} value={value} className={`btn btn-small ${danger ? "btn-danger" : ""}`}>{confirmLabel ?? label}</button>
      <button type="button" className="btn btn-small btn-secondary" onClick={() => setAsking(false)}>Cancel</button>
    </span>
  );
}
