"use client";

import FieldError from "./FieldError";

// A required Yes/No question that asks for a written explanation when the answer
// matches `explainWhen`. Controlled by the pickup form so its answers survive
// a failed submit and can be saved as a draft.
export default function YesNoQuestion({ name, label, explainWhen, explainLabel, value, note, onChange, onNoteChange, error, noteError }: {
  name: string; label: string; explainWhen: "yes" | "no"; explainLabel: string;
  value: string; note: string; onChange: (v: string) => void; onNoteChange: (v: string) => void;
  error?: string; noteError?: string;
}) {
  return (
    <fieldset className={`pickup-field${error ? " has-error" : ""}`} id={`field-${name}`} aria-describedby={error ? `${name}-error` : undefined}>
      <legend>{label}</legend>
      <div className="pickup-choices pickup-choices-2">
        {(["yes", "no"] as const).map(v => (
          <label key={v} className="pickup-choice">
            <input type="radio" name={name} value={v} checked={value === v} onChange={() => onChange(v)} />
            <span>{v === "yes" ? "Yes" : "No"}</span>
          </label>
        ))}
      </div>
      <FieldError id={`${name}-error`} message={error} />
      {value === explainWhen && (
        <div className={`pickup-field pickup-subfield${noteError ? " has-error" : ""}`} id={`field-${name}Note`}>
          <label htmlFor={`${name}-note`}>{explainLabel}</label>
          <textarea id={`${name}-note`} name={`${name}Note`} rows={2} maxLength={200} value={note}
            onChange={e => onNoteChange(e.target.value)} aria-invalid={!!noteError} aria-describedby={noteError ? `${name}Note-error` : undefined} />
          <FieldError id={`${name}Note-error`} message={noteError} />
        </div>
      )}
    </fieldset>
  );
}
