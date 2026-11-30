"use client";

import "./globals.css";
import { PREFS_INIT_SCRIPT } from "./theme";

// Replaces the root layout when the layout itself fails, so it brings its own
// <html>/<body> and can't rely on the session or the app shell.
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: PREFS_INIT_SCRIPT }} />
        <title>Something went wrong · Campus Waste Dashboard</title>
      </head>
      <body>
        <main className="status-page" style={{ minHeight: "100dvh" }}>
          <div className="card status-page-card" role="alert">
            <span className="status-page-icon tone-red" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 3.5 2.5 20h19z" />
                <path d="M12 10v4.5" />
                <circle cx="12" cy="17.2" r="0.6" fill="currentColor" />
              </svg>
            </span>
            <h1>The dashboard hit a problem</h1>
            <p>Something failed while loading the app. Try again, or reload the page in a minute.</p>
            <div className="status-page-actions">
              <button type="button" className="btn" onClick={reset}>Try again</button>
              <a className="btn btn-secondary" href="/">Reload home</a>
            </div>
            {error.digest && <p className="status-page-ref">Reference: {error.digest}</p>}
          </div>
        </main>
      </body>
    </html>
  );
}
