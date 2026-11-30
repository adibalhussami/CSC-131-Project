"use client";

import { useEffect, useRef } from "react";

const isVisible = (el: HTMLElement) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";

// Plain GET form to /search. Pressing "/" anywhere outside a text field focuses it.
export default function SearchBox({ defaultValue = "", className = "search-box" }: { defaultValue?: string; className?: string }) {
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName))) return;
      // Several boxes can be mounted (sidebar + /search page); exactly one
      // handles the key: the page's large box, else any visible one. If all are
      // hidden (icon rail, closed phone drawer), the first goes to /search.
      const boxes = Array.from(document.querySelectorAll<HTMLInputElement>('form[role="search"] input[name="q"]'));
      const target = boxes.find(b => isVisible(b) && b.closest(".search-box-large")) ?? boxes.find(isVisible);
      const mine = ref.current;
      if (!mine || (target ? target !== mine : boxes[0] !== mine)) return;
      e.preventDefault();
      if (!target) {
        window.location.href = "/search";
        return;
      }
      mine.focus();
      mine.select();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <form className={className} action="/search" method="get" role="search">
      <svg className="nav-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
        <circle cx="8.8" cy="8.8" r="5.6" />
        <path d="M13 13l4.2 4.2" />
      </svg>
      <input ref={ref} type="search" name="q" defaultValue={defaultValue} placeholder="Search…" aria-label="Search buildings, bins, pickups and more" />
      <kbd title='Press "/" to search'>/</kbd>
    </form>
  );
}
