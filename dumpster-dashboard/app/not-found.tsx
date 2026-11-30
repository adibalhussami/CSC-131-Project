import type { Metadata } from "next";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <main className="status-page">
      <div className="card status-page-card">
        <span className="status-page-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 7h16M9.5 7V5h5v2M6 7l1 12a1.5 1.5 0 0 0 1.5 1.4h7A1.5 1.5 0 0 0 17 19l1-12" />
            <path d="M10 11v6M14 11v6" />
          </svg>
        </span>
        <p className="status-page-code">Error 404</p>
        <h1>Page not found</h1>
        <p>We couldn&apos;t find that page. It may have moved, or the link might be mistyped.</p>
        <div className="status-page-actions">
          <a className="btn" href="/">Back to home</a>
          <a className="btn btn-secondary" href="/map">Open campus map</a>
        </div>
      </div>
    </main>
  );
}
