import type { ReactNode } from "react";

export type Crumb = { label: string; href?: string };

/**
 * Standard page header: optional breadcrumbs and eyebrow, the page's <h1>,
 * a one-line description, and an actions slot aligned right (wraps below on
 * phones).
 *
 * - title:       page name, rendered as the h1 (.page-title)
 * - description: short intro under the title (.page-intro)
 * - eyebrow:     small line above the title, e.g. <><span className="dot" />Data as of …</>
 * - breadcrumbs: [{ label, href? }], last item is the current page
 * - actions:     buttons/links, e.g. <a className="btn" href="/records/new">Log a pickup</a>
 * - className:   extra classes on the <header>
 */
export default function PageHeader({ title, description, eyebrow, breadcrumbs, actions, className }: {
  title: ReactNode;
  description?: ReactNode;
  eyebrow?: ReactNode;
  breadcrumbs?: Crumb[];
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <header className={className ? `page-header ${className}` : "page-header"}>
      <div className="page-header-main">
        {breadcrumbs && breadcrumbs.length > 0 && (
          <nav className="breadcrumbs page-breadcrumbs" aria-label="Breadcrumb">
            <ol>
              {breadcrumbs.map((c, i) => {
                const last = i === breadcrumbs.length - 1;
                return (
                  <li key={i} aria-current={last ? "page" : undefined}>
                    {c.href && !last ? <a href={c.href}>{c.label}</a> : c.label}
                  </li>
                );
              })}
            </ol>
          </nav>
        )}
        {eyebrow && <p className="page-eyebrow">{eyebrow}</p>}
        <h1 className="page-title">{title}</h1>
        {description && <p className="page-intro">{description}</p>}
      </div>
      {actions && <div className="page-header-actions">{actions}</div>}
    </header>
  );
}
