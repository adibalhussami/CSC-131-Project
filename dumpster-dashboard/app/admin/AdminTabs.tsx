"use client";

import { usePathname } from "next/navigation";

export const ADMIN_TABS = [
  { href: "/admin", label: "Overview", exact: true },
  { href: "/admin/buildings", label: "Buildings" },
  { href: "/admin/bins", label: "Bins & QR Codes" },
  { href: "/admin/drivers", label: "Drivers" },
  { href: "/admin/staff", label: "Staff" },
  { href: "/admin/rates", label: "Cost Rates" },
  { href: "/admin/data", label: "Data" },
  { href: "/admin/audit", label: "Audit log" },
];

export default function AdminTabs() {
  const pathname = usePathname();
  return (
    <nav className="admin-tabs" aria-label="Admin sections">
      {ADMIN_TABS.map(t => {
        const active = t.exact ? pathname === t.href : pathname === t.href || pathname.startsWith(`${t.href}/`);
        return (
          <a key={t.href} href={t.href} className={active ? "admin-tab active" : "admin-tab"} aria-current={active ? "page" : undefined}>
            {t.label}
          </a>
        );
      })}
    </nav>
  );
}
