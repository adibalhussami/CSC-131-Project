"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import type { UserRole } from "@prisma/client";
import Sidebar from "./Sidebar";
import TopBar from "./components/TopBar";
import { SIDEBAR_STORAGE_KEY } from "./theme";

const MOBILE_QUERY = "(max-width: 700px)";

// The collapsed state lives on <html data-sidebar> (PREFS_INIT_SCRIPT sets it
// before paint); React state mirrors it for labels and tooltips.
export default function AppShell({ loggedIn, role, userName, children }: { loggedIn: boolean; role: UserRole | null; userName?: string | null; children: React.ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    setCollapsed(document.documentElement.dataset.sidebar === "collapsed");
  }, []);

  useEffect(() => setDrawerOpen(false), [pathname]);

  useEffect(() => {
    if (!drawerOpen) return;
    document.querySelector<HTMLElement>("#app-sidebar .nav-link")?.focus();
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setDrawerOpen(false);
    }
    const mq = window.matchMedia(MOBILE_QUERY);
    const onChange = () => { if (!mq.matches) setDrawerOpen(false); };
    document.addEventListener("keydown", onKey);
    mq.addEventListener("change", onChange);
    return () => {
      document.removeEventListener("keydown", onKey);
      mq.removeEventListener("change", onChange);
    };
  }, [drawerOpen]);

  function toggle() {
    // On phones the same header button closes the drawer.
    if (window.matchMedia(MOBILE_QUERY).matches) {
      setDrawerOpen(false);
      return;
    }
    setCollapsed(c => {
      const next = !c;
      try { localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? "1" : "0"); } catch {}
      if (next) document.documentElement.dataset.sidebar = "collapsed";
      else delete document.documentElement.dataset.sidebar;
      return next;
    });
  }

  const cls = ["app-shell", collapsed && "sidebar-collapsed", drawerOpen && "mobile-nav-open"].filter(Boolean).join(" ");

  return (
    <div className={cls}>
      <a className="skip-link" href="#main-content">Skip to content</a>
      <Sidebar loggedIn={loggedIn} role={role} collapsed={collapsed} onToggle={toggle} />
      <button type="button" className="sidebar-backdrop" tabIndex={-1} aria-hidden="true" onClick={() => setDrawerOpen(false)} />
      <div className="app-content" id="main-content" tabIndex={-1}>
        <TopBar userName={loggedIn ? userName ?? null : null} role={role} drawerOpen={drawerOpen} onOpenDrawer={() => setDrawerOpen(true)} />
        {children}
      </div>
    </div>
  );
}
