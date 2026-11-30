// Route-level fallback while a page's server data loads. Generic dashboard
// shape: header, a row of stat cards, two large panels.
export default function Loading() {
  return (
    <main aria-busy="true">
      <span className="sr-only" role="status">Loading…</span>
      <div aria-hidden="true">
        <span className="skeleton skeleton-eyebrow" />
        <span className="skeleton skeleton-title" />
        <span className="skeleton skeleton-intro" />
        <div className="skeleton-grid">
          {[0, 1, 2, 3].map(i => (
            <div className="card skeleton-card" key={i}>
              <span className="skeleton skeleton-line" style={{ width: "45%" }} />
              <span className="skeleton skeleton-line" style={{ height: 24, width: "60%" }} />
              <span className="skeleton skeleton-line" style={{ width: "80%" }} />
            </div>
          ))}
        </div>
        <div className="skeleton-grid">
          {[0, 1].map(i => (
            <div className="card skeleton-card skeleton-card-lg" key={i}>
              <span className="skeleton skeleton-line" style={{ width: "35%" }} />
              <span className="skeleton skeleton-fill" />
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}
