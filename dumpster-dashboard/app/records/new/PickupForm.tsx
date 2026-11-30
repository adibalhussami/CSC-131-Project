"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { submitPickup } from "../../actions";
import FieldError from "./FieldError";
import OverflowPhotos from "./OverflowPhotos";
import YesNoQuestion from "./YesNoQuestion";
import { useOnline } from "./useOnline";
import { PICKUP_FIELD_ORDER, PICKUP_MESSAGES, type PickupErrors, type PickupField } from "./pickupTypes";

type Option = { value: string; label: string };
type Values = {
  location: string; binId: string; wasteStream: string; containerSize: string; fullnessPercent: string;
  contamination: string; overflow: boolean; serviceCompleted: string; serviceCompletedNote: string;
  maintenance: string; maintenanceNote: string; comments: string;
};

const EMPTY: Values = {
  location: "", binId: "", wasteStream: "", containerSize: "", fullnessPercent: "", contamination: "NONE", overflow: false,
  serviceCompleted: "", serviceCompletedNote: "", maintenance: "", maintenanceNote: "", comments: "",
};

const DRAFT_PREFIX = "pickup-draft:";
const DRAFT_MAX_AGE_MS = 12 * 3_600_000; // a shift; older drafts are stale
const FULLNESS = [0, 25, 50, 75, 100];
const fullnessTone = (p: number) => (p >= 80 ? "red" : p >= 50 ? "yellow" : "green");

export function clearPickupDrafts() {
  try {
    Object.keys(localStorage).filter(k => k.startsWith(DRAFT_PREFIX)).forEach(k => localStorage.removeItem(k));
  } catch { /* storage blocked */ }
}

// Same rules as submitPickup, checked first so the driver sees mistakes
// without a round trip (which may be slow or impossible out in the field).
function validate(v: Values, manual: boolean, needsSize: boolean): PickupErrors {
  const bad: PickupField[] = [];
  if (manual && !v.location) bad.push("location");
  if (manual && !v.wasteStream) bad.push("wasteStream");
  if (needsSize && !v.containerSize) bad.push("containerSize");
  if (!v.fullnessPercent) bad.push("fullnessPercent");
  if (!v.contamination) bad.push("contamination");
  if (!v.serviceCompleted) bad.push("serviceCompleted");
  else if (v.serviceCompleted === "no" && !v.serviceCompletedNote.trim()) bad.push("serviceCompletedNote");
  if (!v.maintenance) bad.push("maintenance");
  else if (v.maintenance === "yes" && !v.maintenanceNote.trim()) bad.push("maintenanceNote");
  return Object.fromEntries(bad.map(f => [f, PICKUP_MESSAGES[f]]));
}

function focusFirst(errors: PickupErrors) {
  const first = PICKUP_FIELD_ORDER.find(f => errors[f]);
  const el = first && document.getElementById(`field-${first}`);
  if (!el) return;
  el.scrollIntoView({ behavior: "smooth", block: "center" });
  el.querySelector<HTMLElement>("input:not([type=hidden]), select, textarea")?.focus({ preventScroll: true });
}

export default function PickupForm({ binCode, needsSize, locations, wasteStreams, containerSizes, contaminationLevels, initialBinId, stepOne }: {
  binCode: string | null; needsSize: boolean; locations: Option[]; wasteStreams: Option[]; containerSizes: string[];
  contaminationLevels: Option[]; initialBinId?: string; stepOne: React.ReactNode;
}) {
  const manual = !binCode;
  const draftKey = `${DRAFT_PREFIX}${binCode ?? "manual"}`;
  const [values, setValues] = useState<Values>({ ...EMPTY, binId: initialBinId ?? "" });
  const [errors, setErrors] = useState<PickupErrors>({});
  const [message, setMessage] = useState("");
  const [restoredAt, setRestoredAt] = useState<number | null>(null);
  const [pending, startTransition] = useTransition();
  const online = useOnline();
  const router = useRouter();
  const [ready, setReady] = useState(false); // draft checked; saving may start

  // Bring back answers that were never sent (no signal, closed tab, expired sign-in).
  useEffect(() => {
    try {
      const raw = localStorage.getItem(draftKey);
      const draft = raw ? JSON.parse(raw) as { at: number; values: Partial<Values> } : null;
      if (draft && Date.now() - draft.at < DRAFT_MAX_AGE_MS) {
        setValues(v => ({ ...v, ...draft.values }));
        setRestoredAt(draft.at);
      } else if (raw) localStorage.removeItem(draftKey);
    } catch { /* storage blocked or bad JSON */ }
    setReady(true);
  }, [draftKey]);

  useEffect(() => {
    if (!ready) return;
    try {
      const touched = (Object.keys(EMPTY) as (keyof Values)[]).some(k => k !== "binId" && values[k] !== EMPTY[k]);
      if (touched) localStorage.setItem(draftKey, JSON.stringify({ at: Date.now(), values }));
      else localStorage.removeItem(draftKey);
    } catch { /* storage full or blocked */ }
  }, [values, draftKey, ready]);

  function set<K extends keyof Values>(k: K, v: Values[K]) {
    setValues(prev => ({ ...prev, [k]: v }));
    // Clear a field's error as soon as it's answered.
    const field = k as PickupField;
    if (errors[field]) setErrors(({ [field]: _, ...rest }) => rest);
  }

  function startOver() {
    setValues({ ...EMPTY, binId: initialBinId ?? "" });
    setErrors({});
    setMessage("");
    setRestoredAt(null);
    try { localStorage.removeItem(draftKey); } catch { /* ignore */ }
  }

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const found = validate(values, manual, needsSize);
    if (Object.keys(found).length) {
      setErrors(found);
      setMessage(`${Object.keys(found).length === 1 ? "One question needs" : `${Object.keys(found).length} questions need`} an answer.`);
      focusFirst(found);
      return;
    }
    if (!navigator.onLine) {
      setMessage("You're offline. Your answers are saved on this phone. Submit again once you have signal.");
      return;
    }
    const data = new FormData(e.currentTarget);
    setMessage("");
    startTransition(async () => {
      try {
        const r = await submitPickup(data);
        if (r.ok) {
          clearPickupDrafts();
          router.push(`/records/new?saved=${r.id}${r.photosSkipped ? `&photosSkipped=${r.photosSkipped}` : ""}`);
          return;
        }
        setErrors(r.errors);
        setMessage(r.message ?? "Some answers need another look.");
        focusFirst(r.errors);
      } catch {
        setMessage("Couldn't reach the server. Your answers are saved on this phone. Try again when you have signal.");
      }
    });
  }

  const required = [manual, manual, needsSize, true, true, true, true].filter(Boolean).length;
  const answered = [
    manual && values.location, manual && values.wasteStream, needsSize && values.containerSize,
    values.fullnessPercent, values.contamination, values.serviceCompleted, values.maintenance,
  ].filter(Boolean).length;

  return (
    <form className="pickup-form" onSubmit={submit} noValidate>
      {!online && (
        <p className="pickup-offline" role="status">
          <b>You&apos;re offline.</b> Keep going: your answers are saved on this phone, and you can submit once you have signal.
        </p>
      )}
      {restoredAt && (
        <p className="pickup-restored" role="status">
          Restored your unsent answers from {new Date(restoredAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}.
          {" "}<button type="button" className="pickup-link" onClick={startOver}>Start over</button>
        </p>
      )}

      <section className="pickup-step" aria-labelledby="step-bin">
        <h2 className="pickup-step-title" id="step-bin"><span className="pickup-step-num">1</span> Bin</h2>
        {stepOne}
        {binCode && <input type="hidden" name="binCode" value={binCode} />}
        {manual && (
          <>
            <div className={`pickup-field${errors.location ? " has-error" : ""}`} id="field-location">
              <label htmlFor="location">Location</label>
              <select id="location" name="location" value={values.location} onChange={e => set("location", e.target.value)}
                aria-invalid={!!errors.location} aria-describedby={errors.location ? "location-error" : undefined}>
                <option value="" disabled>Select a location&hellip;</option>
                {locations.map(l => <option key={l.value} value={l.value}>{l.label}</option>)}
              </select>
              <FieldError id="location-error" message={errors.location} />
            </div>

            <div className="pickup-field">
              <label htmlFor="binId">Bin ID <span className="pickup-optional">optional</span></label>
              <input id="binId" name="binId" type="text" placeholder="e.g. CSUS-ALP-LF-01" autoCapitalize="characters"
                value={values.binId} onChange={e => set("binId", e.target.value)} />
            </div>

            <fieldset className={`pickup-field${errors.wasteStream ? " has-error" : ""}`} id="field-wasteStream">
              <legend>Waste stream</legend>
              <div className="pickup-choices">
                {wasteStreams.map(s => (
                  <label key={s.value} className="pickup-choice">
                    <input type="radio" name="wasteStream" value={s.value} checked={values.wasteStream === s.value} onChange={() => set("wasteStream", s.value)} />
                    <span>{s.label}</span>
                  </label>
                ))}
              </div>
              <FieldError id="wasteStream-error" message={errors.wasteStream} />
            </fieldset>
          </>
        )}
        {needsSize && (
          <div className={`pickup-field${errors.containerSize ? " has-error" : ""}`} id="field-containerSize">
            <label htmlFor="containerSize">Container type / size</label>
            <select id="containerSize" name="containerSize" value={values.containerSize} onChange={e => set("containerSize", e.target.value)}
              aria-invalid={!!errors.containerSize} aria-describedby={errors.containerSize ? "containerSize-error" : undefined}>
              <option value="" disabled>Select a size&hellip;</option>
              {containerSizes.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
            <FieldError id="containerSize-error" message={errors.containerSize} />
          </div>
        )}
      </section>

      <section className="pickup-step" aria-labelledby="step-condition">
        <h2 className="pickup-step-title" id="step-condition"><span className="pickup-step-num">2</span> Condition</h2>
        <fieldset className={`pickup-field${errors.fullnessPercent ? " has-error" : ""}`} id="field-fullnessPercent">
          <legend>How full was it?</legend>
          <div className="pickup-choices pickup-choices-5">
            {FULLNESS.map(p => (
              <label key={p} className={`pickup-choice pickup-tone-${fullnessTone(p)}`}>
                <input type="radio" name="fullnessPercent" value={p} checked={values.fullnessPercent === String(p)} onChange={() => set("fullnessPercent", String(p))} />
                <span>{p}%</span>
              </label>
            ))}
          </div>
          <FieldError id="fullnessPercent-error" message={errors.fullnessPercent} />
        </fieldset>

        <fieldset className={`pickup-field${errors.contamination ? " has-error" : ""}`} id="field-contamination">
          <legend>Contamination</legend>
          <div className="pickup-choices">
            {contaminationLevels.map((c, i) => (
              <label key={c.value} className={`pickup-choice pickup-tone-${["green", "yellow", "red"][i] ?? "red"}`}>
                <input type="radio" name="contamination" value={c.value} checked={values.contamination === c.value} onChange={() => set("contamination", c.value)} />
                <span>{c.label}</span>
              </label>
            ))}
          </div>
          <FieldError id="contamination-error" message={errors.contamination} />
        </fieldset>

        <div className="pickup-field">
          <OverflowPhotos overflow={values.overflow} onOverflowChange={v => set("overflow", v)} />
        </div>
      </section>

      <section className="pickup-step" aria-labelledby="step-issues">
        <h2 className="pickup-step-title" id="step-issues"><span className="pickup-step-num">3</span> Service &amp; issues</h2>
        <YesNoQuestion name="serviceCompleted" label="Was the service completed?" explainWhen="no" explainLabel="Why wasn't the service completed?"
          value={values.serviceCompleted} note={values.serviceCompletedNote}
          onChange={v => set("serviceCompleted", v)} onNoteChange={v => set("serviceCompletedNote", v)}
          error={errors.serviceCompleted} noteError={errors.serviceCompletedNote} />
        <YesNoQuestion name="maintenance" label="Is there a maintenance issue or damaged bin?" explainWhen="yes" explainLabel="Describe the issue"
          value={values.maintenance} note={values.maintenanceNote}
          onChange={v => set("maintenance", v)} onNoteChange={v => set("maintenanceNote", v)}
          error={errors.maintenance} noteError={errors.maintenanceNote} />
        <div className="pickup-field">
          <label htmlFor="comments">Comments <span className="pickup-optional">optional</span></label>
          <textarea id="comments" name="comments" rows={3} maxLength={1000} value={values.comments} onChange={e => set("comments", e.target.value)} />
        </div>
      </section>

      <div className="pickup-submit-bar">
        <div className="pickup-submit-status" aria-live="polite">
          {message
            ? <span className="pickup-submit-message">{message}</span>
            : <span>{answered} of {required} answered</span>}
        </div>
        <button className="btn pickup-submit" type="submit" disabled={pending}>
          {pending ? "Saving…" : "Log pickup"}
        </button>
      </div>
    </form>
  );
}
