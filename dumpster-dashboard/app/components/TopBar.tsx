"use client";

import { usePathname } from "next/navigation";
import type { UserRole } from "@prisma/client";
import { pageContext } from "../Sidebar";
import BrandMark from "./BrandMark";
import UserMenu from "./UserMenu";

// Slim bar above every page: drawer button + brand on phones, breadcrumb trail
// on desktop, account menu on the right.
export default function TopBar({ userName, role, drawerOpen, onOpenDrawer }: {
  userName: string | null; role: UserRole | null; drawerOpen: boolean; onOpenDrawer: () => void;
}) {
  const pathname = usePathname();
  const trail = pageContext(pathname);
  const current = trail.length ? trail[trail.length - 1].label : "Campus Waste";

  return (
    <header className="app-topbar">
      <button type="button" className="topbar-icon-btn topbar-menu-btn" onClick={onOpenDrawer}
        aria-label="Open navigation" aria-expanded={drawerOpen} aria-controls="app-sidebar">
        <svg className="nav-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
          <path d="M3 5.5h14M3 10h14M3 14.5h14" />
        </svg>
      </button>
      <a className="topbar-mobile-brand" href="/">
        <BrandMark />
        <span>{current}</span>
      </a>
      <div className="topbar-context">
        {trail.length > 0 && (
          <nav className="breadcrumbs" aria-label="Breadcrumb">
            <ol>
              {trail.map((c, i) => {
                const last = i === trail.length - 1;
                return (
                  <li key={i} aria-current={last ? "page" : undefined}>
                    {c.href && !last ? <a href={c.href}>{c.label}</a> : c.label}
                  </li>
                );
              })}
            </ol>
          </nav>
        )}
      </div>
      <div className="topbar-actions">
        {userName && <UserMenu name={userName} role={role} />}
      </div>
    </header>
  );
}
