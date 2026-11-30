"use client";

import { useEffect, useState } from "react";

// A toast for the result of a form post (the action redirects back with a
// flag in the URL). The flag is dropped from the address bar so a reload or a
// shared link doesn't show it again. Errors stay until dismissed.
export default function Flash({ message, tone = "success", clear = [] }: {
  message?: string | null; tone?: "success" | "error"; clear?: string[];
}) {
  const [open, setOpen] = useState(!!message);

  useEffect(() => {
    setOpen(!!message);
    if (!message) return;
    if (clear.length) {
      const url = new URL(location.href);
      clear.forEach(k => url.searchParams.delete(k));
      history.replaceState(history.state, "", `${url.pathname}${url.search}${url.hash}`);
    }
    if (tone === "success") {
      const t = setTimeout(() => setOpen(false), 6000);
      return () => clearTimeout(t);
    }
  }, [message]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!open || !message) return null;
  return (
    <div className={`flash flash-${tone}`} role={tone === "error" ? "alert" : "status"}>
      <span className="flash-icon" aria-hidden="true">{tone === "error" ? "!" : "✓"}</span>
      <span className="flash-text">{message}</span>
      <button type="button" className="flash-close" onClick={() => setOpen(false)} aria-label="Dismiss">&times;</button>
    </div>
  );
}
