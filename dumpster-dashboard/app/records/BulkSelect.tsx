"use client";

import { useEffect, useRef, useState } from "react";
import { deleteRecords } from "./actions";

const FORM_ID = "bulk-delete";
const boxes = () => Array.from(document.querySelectorAll<HTMLInputElement>(`input[name="ids"][form="${FORM_ID}"]`));

// Row checkboxes live in the table but belong to this form through their
// `form` attribute, so the table needs no wrapping form.
function useSelection() {
  const [state, setState] = useState({ selected: 0, total: 0, ready: false });
  useEffect(() => {
    const update = () => {
      const all = boxes();
      setState({ selected: all.filter(b => b.checked).length, total: all.length, ready: true });
    };
    update();
    document.addEventListener("change", update);
    document.addEventListener("bulk-select", update);
    return () => {
      document.removeEventListener("change", update);
      document.removeEventListener("bulk-select", update);
    };
  }, []);
  return state;
}

export function RowCheckbox({ id, label }: { id: number; label: string }) {
  return <input type="checkbox" name="ids" value={id} form={FORM_ID} className="row-check" aria-label={label} />;
}

export function SelectAll() {
  const { selected, total } = useSelection();
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = selected > 0 && selected < total;
  }, [selected, total]);
  return (
    <input
      ref={ref}
      type="checkbox"
      className="row-check"
      aria-label="Select all records on this page"
      checked={total > 0 && selected === total}
      disabled={total === 0}
      onChange={e => {
        const on = e.target.checked;
        boxes().forEach(b => { b.checked = on; });
        document.dispatchEvent(new Event("bulk-select"));
      }}
    />
  );
}

export function BulkDeleteBar({ returnTo }: { returnTo: string }) {
  const { selected, ready } = useSelection();
  const none = ready && selected === 0;
  return (
    <form id={FORM_ID} action={deleteRecords} className={`bulk-bar${none ? "" : " bulk-bar-active"}`} aria-label="Bulk actions">
      <input type="hidden" name="returnTo" value={returnTo} />
      <span className="bulk-count" aria-live="polite">
        {none ? "Select rows to delete several records at once." : ready ? `${selected} selected` : "Selected records"}
      </span>
      {!none && (
        <>
          <label className="bulk-confirm">
            <input type="checkbox" name="confirm" value="yes" required />
            Yes, permanently delete {ready ? (selected === 1 ? "this record" : `these ${selected} records`) : "them"}
          </label>
          <button type="submit" className="btn btn-small btn-danger">Delete selected</button>
        </>
      )}
    </form>
  );
}
