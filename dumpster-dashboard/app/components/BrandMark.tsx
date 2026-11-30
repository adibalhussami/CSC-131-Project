// The app's bin mark on the theme's gradient tile. Same glyph as app/icon.svg.
export default function BrandMark() {
  return (
    <span className="app-brand-mark" aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 7h16M9.5 7V5h5v2M6 7l1 12a1.5 1.5 0 0 0 1.5 1.4h7A1.5 1.5 0 0 0 17 19l1-12" />
        <path d="M10 11v6M14 11v6" />
      </svg>
    </span>
  );
}
