"use client";

import { useState } from "react";

// Password / PIN field with a Show/Hide toggle, so drivers can check a PIN
// typed with gloves on before submitting.
export default function SecretInput({ id, name, label, ...rest }: {
  id: string; name: string; label: string;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "id" | "name" | "type">) {
  const [shown, setShown] = useState(false);
  return (
    <div className="secret-field">
      <input id={id} name={name} type={shown ? "text" : "password"} spellCheck={false} {...rest} />
      <button type="button" className="secret-toggle" onClick={() => setShown(s => !s)}
        aria-label={shown ? `Hide ${label}` : `Show ${label}`} aria-pressed={shown} aria-controls={id}>
        {shown ? "Hide" : "Show"}
      </button>
    </div>
  );
}
