"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { UserRole } from "@prisma/client";
import { logout } from "../actions";
import { IconLogout, IconSettings, roleLabel } from "../Sidebar";

function initials(name: string) {
  const parts = name.trim().split(/[\s._-]+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : name.slice(0, 2);
  return letters.toUpperCase();
}

// Disclosure menu (button + panel), closed by Escape or a click outside.
export default function UserMenu({ name, role }: { name: string; role: UserRole | null }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    function onDown(e: PointerEvent) {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    }
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="user-menu" ref={root}
      onBlur={e => { if (!root.current?.contains(e.relatedTarget as Node | null)) setOpen(false); }}>
      <button ref={trigger} type="button" className="user-menu-trigger" aria-expanded={open} aria-controls={panelId}
        aria-label={`Account menu for ${name}`} onClick={() => setOpen(o => !o)}>
        <span className="avatar" aria-hidden="true">{initials(name)}</span>
        <span className="user-menu-name">{name}</span>
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m6 8 4 4 4-4" />
        </svg>
      </button>
      {open && (
        <div className="user-menu-panel" id={panelId}>
          <div className="user-menu-head">
            <b>{name}</b>
            {role && <span>{roleLabel(role)} account</span>}
          </div>
          <a className="user-menu-item" href="/settings">
            <IconSettings className="nav-icon" />
            Settings
          </a>
          <form action={logout}>
            <button type="submit" className="user-menu-item danger">
              <IconLogout className="nav-icon" />
              Log out
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
