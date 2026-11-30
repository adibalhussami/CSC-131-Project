"use client";

import { useEffect } from "react";

// Arrow keys move focus between days in the month grid (left/right one day,
// up/down one week), Home/End jump to the week's ends; Enter opens the day.
export default function CalendarKeys({ gridId }: { gridId: string }) {
  useEffect(() => {
    const grid = document.getElementById(gridId);
    if (!grid) return;
    const onKey = (e: KeyboardEvent) => {
      const links = Array.from(grid.querySelectorAll<HTMLAnchorElement>(".cal-day a"));
      const i = links.indexOf(document.activeElement as HTMLAnchorElement);
      if (i < 0) return;
      const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
      let next = step === undefined ? -1 : i + step;
      if (e.key === "Home") next = i - (i % 7);
      if (e.key === "End") next = i - (i % 7) + 6;
      if (next < 0 || next >= links.length || next === i) return;
      e.preventDefault();
      links[next].focus();
    };
    grid.addEventListener("keydown", onKey);
    return () => grid.removeEventListener("keydown", onKey);
  }, [gridId]);
  return null;
}
