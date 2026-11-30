"use client";

import { usePathname } from "next/navigation";
import type { UserRole } from "@prisma/client";
import { logout } from "./actions";
import SearchBox from "./SearchBox";
import BrandMark from "./components/BrandMark";

type IconProps = { className?: string };

function IconDashboard({ className }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6">
      <rect x="2.5" y="2.5" width="6.5" height="6.5" rx="1.4" />
      <rect x="11" y="2.5" width="6.5" height="4" rx="1.4" />
      <rect x="11" y="8.5" width="6.5" height="9" rx="1.4" />
      <rect x="2.5" y="11" width="6.5" height="6.5" rx="1.4" />
    </svg>
  );
}

function IconPlus({ className }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
      <circle cx="10" cy="10" r="7.5" />
      <path d="M10 6.5v7M6.5 10h7" />
    </svg>
  );
}

function IconList({ className }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
      <path d="M7 5.5h10M7 10h10M7 14.5h10" />
      <circle cx="3.2" cy="5.5" r="1" fill="currentColor" stroke="none" />
      <circle cx="3.2" cy="10" r="1" fill="currentColor" stroke="none" />
      <circle cx="3.2" cy="14.5" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

function IconQr({ className }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6">
      <rect x="2.5" y="2.5" width="5.5" height="5.5" rx="1" />
      <rect x="12" y="2.5" width="5.5" height="5.5" rx="1" />
      <rect x="2.5" y="12" width="5.5" height="5.5" rx="1" />
      <path d="M12.5 12.5h2.3v2.3h-2.3zM15.5 12.5h2v2M12.5 17.5h2.3M17.5 15.5v2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function IconMap({ className }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M10 17.5s-5.5-5-5.5-9.2a5.5 5.5 0 0 1 11 0c0 4.2-5.5 9.2-5.5 9.2z" />
      <circle cx="10" cy="8.2" r="2" />
    </svg>
  );
}

function IconCost({ className }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M10 2.8v14.4M13.4 5.8c0-1.3-1.5-2.3-3.4-2.3s-3.4 1-3.4 2.3S7.7 8 10 8s3.4 1 3.4 2.3-1.5 2.3-3.4 2.3-3.4-1-3.4-2.3" />
    </svg>
  );
}

function IconCalendar({ className }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2.5" y="4" width="15" height="13.5" rx="2" />
      <path d="M2.5 8h15M6.5 2.5v3M13.5 2.5v3" />
      <path d="M6 11.2h1.5M9.25 11.2h1.5M12.5 11.2H14M6 14.2h1.5M9.25 14.2h1.5" />
    </svg>
  );
}

function IconTasks({ className }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2.5" y="2.5" width="15" height="15" rx="2.2" />
      <path d="M6 7.2l1.4 1.4L10 6M6 12.7l1.4 1.4 2.6-2.6M12 7.5h2.5M12 13h2.5" />
    </svg>
  );
}

export function IconLogout({ className }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M8 17H4.5A1.5 1.5 0 0 1 3 15.5v-11A1.5 1.5 0 0 1 4.5 3H8" />
      <path d="M13 13.5 17 10l-4-3.5" />
      <path d="M17 10H7.5" />
    </svg>
  );
}

export function IconPanelHide({ className }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2.5" y="3.5" width="15" height="13" rx="2.2" />
      <path d="M7.8 3.5v13" />
      <path d="M13.3 8l-2 2 2 2" />
    </svg>
  );
}

export function IconSettings({ className }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="10" cy="10" r="2.6" />
      <path d="M10 3v2M10 15v2M17 10h-2M5 10H3M14.95 5.05l-1.4 1.4M6.45 13.55l-1.4 1.4M14.95 14.95l-1.4-1.4M6.45 6.45l-1.4-1.4" />
    </svg>
  );
}

function IconShield({ className }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M10 2.8 4 5v4.6c0 3.7 2.6 6.3 6 7.6 3.4-1.3 6-3.9 6-7.6V5l-6-2.2z" />
      <path d="m7.4 10 1.8 1.8 3.4-3.6" />
    </svg>
  );
}

const STAFF: UserRole[] = ["EMPLOYEE", "ADMIN"];
const EVERYONE: UserRole[] = ["EMPLOYEE", "ADMIN", "DRIVER"];
const ADMIN: UserRole[] = ["ADMIN"];

type NavItem = { href: string; label: string; Icon: (p: IconProps) => React.ReactElement; roles: UserRole[]; title?: string; match?: "prefix" };

// Grouped by what people are trying to do. Each tool lives in exactly one place.
const NAV_GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: "Overview",
    items: [
      { href: "/", label: "Dashboard", Icon: IconDashboard, roles: STAFF },
      { href: "/map", label: "Campus Map", Icon: IconMap, roles: EVERYONE },
    ],
  },
  {
    label: "Field work",
    items: [
      { href: "/records/new", label: "Log a Pickup", Icon: IconPlus, roles: EVERYONE },
      { href: "/records", label: "Pickup Records", Icon: IconList, roles: STAFF },
      // Admins manage bins in the Admin Panel; employees get the read-only list.
      { href: "/bins", label: "Bins & QR Codes", Icon: IconQr, roles: ["EMPLOYEE"] },
    ],
  },
  {
    label: "Planning",
    items: [
      { href: "/calendar", label: "Calendar", Icon: IconCalendar, roles: STAFF },
      { href: "/tasks", label: "Tasks", Icon: IconTasks, roles: STAFF },
    ],
  },
  {
    label: "Reports",
    items: [
      { href: "/cost", label: "Cost & Invoices", Icon: IconCost, roles: STAFF },
    ],
  },
  {
    label: "Admin",
    items: [
      { href: "/admin", label: "Admin Panel", title: "Buildings, bins, drivers, cost rates and data", Icon: IconShield, roles: ADMIN, match: "prefix" },
    ],
  },
];

const ROLE_LABEL: Record<UserRole, string> = { ADMIN: "Admin", EMPLOYEE: "Employee", DRIVER: "Driver" };
export const roleLabel = (role: UserRole) => ROLE_LABEL[role];

const ADMIN_TABS: Record<string, string> = { buildings: "Buildings", bins: "Bins", drivers: "Drivers", rates: "Cost rates", data: "Data" };

export type PageCrumb = { label: string; href?: string };

// Breadcrumb trail for the top bar, from the same nav table the sidebar uses,
// so a page only needs a nav entry to get a sensible trail.
export function pageContext(pathname: string): PageCrumb[] {
  if (pathname === "/settings") return [{ label: "Account" }, { label: "Settings" }];
  if (pathname === "/search") return [{ label: "Search" }];
  let best: { group: string; item: NavItem } | null = null;
  for (const g of NAV_GROUPS) {
    for (const item of g.items) {
      const hit = pathname === item.href || (item.href !== "/" && pathname.startsWith(item.href + "/"));
      if (hit && (!best || item.href.length > best.item.href.length)) best = { group: g.label, item };
    }
  }
  if (!best) return [];
  const trail: PageCrumb[] = [{ label: best.group }, { label: best.item.label, href: best.item.href }];
  const rest = pathname.slice(best.item.href.length).split("/").filter(Boolean);
  if (best.item.href === "/admin" && rest[0] && ADMIN_TABS[rest[0]]) trail.push({ label: ADMIN_TABS[rest[0]] });
  return trail;
}

export default function Sidebar({ loggedIn, role, collapsed = false, onToggle }: {
  loggedIn: boolean; role: UserRole | null; collapsed?: boolean; onToggle: () => void;
}) {
  const pathname = usePathname();
  const groups = NAV_GROUPS
    .map(g => ({ ...g, items: g.items.filter(item => role && item.roles.includes(role)) }))
    .filter(g => g.items.length > 0);
  const staff = role === "ADMIN" || role === "EMPLOYEE";
  const isActive = (item: NavItem) => item.match === "prefix" ? pathname === item.href || pathname.startsWith(item.href + "/") : pathname === item.href;
  // In the icon rail the label is visually hidden, so it becomes the tooltip.
  const tip = (label: string, title?: string) => collapsed ? label : title;

  return (
    <aside className="app-sidebar" id="app-sidebar" aria-label="Main navigation">
      <div className="app-sidebar-header">
        <a className="app-brand" href="/" title={collapsed ? "Campus Waste Dashboard" : undefined}>
          <BrandMark />
          <span className="app-brand-text">
            <span className="app-brand-title">Campus Waste</span>
            <span className="app-brand-sub">Sac State · CSC 131</span>
          </span>
        </a>
        <button type="button" className="sidebar-hide-btn" onClick={onToggle}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} title={collapsed ? "Expand sidebar" : "Collapse sidebar"}>
          <IconPanelHide className="nav-icon" />
        </button>
      </div>

      {staff && <SearchBox />}

      <nav className="app-nav-links">
        {groups.map(g => (
          <div className="nav-group" key={g.label}>
            {groups.length > 1 && <div className="nav-group-label">{g.label}</div>}
            {g.items.map(item => {
              const { href, label, title, Icon } = item;
              const active = isActive(item);
              return (
                <a key={href} href={href} title={tip(label, title)} className={active ? "nav-link active" : "nav-link"} aria-current={active ? "page" : undefined}>
                  <Icon className="nav-icon" />
                  <span>{label}</span>
                </a>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="app-sidebar-footer">
        {loggedIn ? (
          <>
            <a href="/settings" title={tip("Settings")} className={pathname === "/settings" ? "nav-link active" : "nav-link"} aria-current={pathname === "/settings" ? "page" : undefined}>
              <IconSettings className="nav-icon" />
              <span>Settings</span>
            </a>
            <form action={logout}>
              <button type="submit" className="nav-link nav-link-button" title={tip("Log Out")}>
                <IconLogout className="nav-icon" />
                <span>Log Out</span>
              </button>
            </form>
          </>
        ) : (
          <>
            <a href="/driver/login" title={tip("Driver Sign-in")} className={pathname === "/driver/login" ? "nav-link active" : "nav-link"}>
              <IconLogout className="nav-icon" />
              <span>Driver Sign-in</span>
            </a>
            <a href="/login" title={tip("Staff Login")} className={pathname === "/login" ? "nav-link active" : "nav-link"}>
              <IconLogout className="nav-icon" />
              <span>Staff Login</span>
            </a>
          </>
        )}
      </div>
    </aside>
  );
}
