"use client";

import { useEffect } from "react";

export default function RouteError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="status-page">
      <div className="card status-page-card" role="alert">
        <span className="status-page-icon tone-red" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 3.5 2.5 20h19z" />
            <path d="M12 10v4.5" />
            <circle cx="12" cy="17.2" r="0.6" fill="currentColor" />
          </svg>
        </span>
        <h1>Something went wrong</h1>
        <p>This page couldn&apos;t load. It&apos;s usually a brief connection problem, so trying again often fixes it. Your saved data is safe.</p>
        <div className="status-page-actions">
          <button type="button" className="btn" onClick={reset}>Try again</button>
          <a className="btn btn-secondary" href="/">Go to home</a>
        </div>
        {error.digest && <p className="status-page-ref">Reference: {error.digest}</p>}
      </div>
    </main>
  );
}
