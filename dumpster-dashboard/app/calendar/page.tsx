import { isStaff, requireUser } from "@/lib/auth";
import { calendarCounts, dayDetails, dayLabel, monthGrid, monthKey, monthLabel, parseMonth, shiftMonth } from "@/lib/calendar";
import { usd } from "@/lib/costs";
import { CAMPUS_WIDE } from "@/lib/invoices";
import { needsAttention, type SearchParams } from "@/lib/records";
import { assigneeName, isOverdue } from "@/lib/tasks";
import { dayKey, parseDay, shortDate } from "@/lib/time";
import { toggleTask } from "../opsActions";
import CalendarKeys from "./CalendarKeys";
import "../tasks/tasks.css";
import "./calendar.css";

export const metadata = { title: "Calendar" };

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const PICKUP_LIMIT = 8;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() || undefined;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export default async function CalendarPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const session = await requireUser();
  // Every staff member can manage tasks; only the Admin Panel is admin-only.
  const canEdit = isStaff(session);
  const sp = await searchParams;
  const month = parseMonth(one(sp.month));
  const dayParam = one(sp.day);
  const day = parseDay(dayParam) ? dayParam! : undefined;
  const grid = monthGrid(month);
  const todayKey = dayKey(new Date());

  const [counts, details] = await Promise.all([
    calendarCounts(grid[0].key, grid[grid.length - 1].key),
    day ? dayDetails(day) : Promise.resolve(null),
  ]);
  const mk = monthKey(month);
  const href = (q: { month?: string; day?: string }) => `/calendar?${new URLSearchParams(q as Record<string, string>)}`;
  const returnTo = href({ month: mk, ...(day ? { day } : {}) });
  const activeDays = grid.filter(g => g.inMonth && counts.has(g.key)).length;

  return (
    <main>
      <h1 className="page-title">Calendar</h1>
      <p className="page-intro">
        Pickups logged, problem pickups, tasks due and hauler invoices for each day (campus time). Pick a day for details.
      </p>

      <div className="cal-toolbar">
        <a className="btn btn-secondary btn-small" href={href({ month: monthKey(shiftMonth(month, -1)) })} aria-label="Previous month">&larr; Prev</a>
        <h2 className="cal-month">{monthLabel(month)}</h2>
        <a className="btn btn-secondary btn-small" href={href({ month: monthKey(shiftMonth(month, 1)) })} aria-label="Next month">Next &rarr;</a>
        <a className={`btn btn-small${day === todayKey ? " btn-secondary" : ""}`} href={href({ month: todayKey.slice(0, 7), day: todayKey })}
          aria-current={day === todayKey ? "date" : undefined}>Today</a>
        <span className="cal-legend" role="note" aria-label="Legend">
          <span className="cal-legend-title">Key:</span>
          <span className="cal-tag cal-tag-pickups" title="Pickups logged that day">Pickups</span>
          <span className="cal-tag cal-tag-problems" title="Pickups that were full, overflowing or contaminated">Problems</span>
          <span className="cal-tag cal-tag-tasks" title="Tasks due that day (faded when all are done)">Tasks due</span>
          <span className="cal-tag cal-tag-invoices" title="Hauler invoices dated that day">Invoices</span>
        </span>
      </div>

      <div className={`cal-layout${details ? " cal-with-panel" : ""}`}>
        <div className="card cal-card">
          <div className="cal-grid cal-weekdays" aria-hidden="true">
            {WEEKDAYS.map(w => <div key={w}>{w}</div>)}
          </div>
          <ol className="cal-grid cal-days" id="cal-days">
            {grid.map(g => {
              const c = counts.get(g.key);
              const cls = ["cal-day",
                g.inMonth ? "" : "cal-outside",
                c ? "cal-active" : "",
                g.key === todayKey ? "cal-today" : "",
                g.key === day ? "cal-selected" : ""].filter(Boolean).join(" ");
              return (
                <li key={g.key} className={cls}>
                  <a href={href({ month: g.inMonth ? mk : g.key.slice(0, 7), day: g.key })} aria-label={dayLabel(g.key)}
                    aria-current={g.key === day ? "date" : undefined}>
                    <span className="cal-date"><span className="cal-dow">{WEEKDAYS[g.weekday]} </span>{g.day}</span>
                    {c && (
                      <span className="cal-tags">
                        {c.pickups > 0 && <span className="cal-tag cal-tag-pickups" title="Pickups logged">{c.pickups}<span className="cal-word"> {c.pickups === 1 ? "pickup" : "pickups"}</span></span>}
                        {c.problems > 0 && <span className="cal-tag cal-tag-problems" title="Problem pickups">{c.problems}<span className="cal-word"> {c.problems === 1 ? "problem" : "problems"}</span></span>}
                        {c.tasks > 0 && <span className={`cal-tag cal-tag-tasks${c.openTasks ? "" : " cal-tag-done"}`} title="Tasks due">{c.tasks}<span className="cal-word"> {c.tasks === 1 ? "task" : "tasks"}</span></span>}
                        {c.invoices > 0 && <span className="cal-tag cal-tag-invoices" title={`Invoices: ${usd(c.invoiced)}`}>{c.invoices}<span className="cal-word"> {c.invoices === 1 ? "invoice" : "invoices"}</span></span>}
                      </span>
                    )}
                  </a>
                </li>
              );
            })}
          </ol>
          <CalendarKeys gridId="cal-days" />
          <p className="cal-keys-hint">Tip: use the arrow keys to move between days.</p>
          {activeDays === 0 && <p className="cal-none">Nothing logged, due or invoiced in {monthLabel(month)}.</p>}
        </div>

        {details && day && (
          <aside className="card cal-panel" aria-label={`Details for ${dayLabel(day)}`}>
            <div className="cal-panel-head">
              <h2>{dayLabel(day)}</h2>
              <a className="cal-close" href={href({ month: mk })} aria-label="Close day details">&times;</a>
            </div>

            <h3>Pickups <small>{plural(details.pickups.length, "pickup")}, {plural(details.problems.length, "problem")}</small></h3>
            {details.pickups.length === 0 ? <p className="cal-muted">No pickups logged.</p> : <>
              <ul className="cal-list">
                {[...details.problems, ...details.pickups.filter(r => !needsAttention(r))].slice(0, PICKUP_LIMIT).map(r => (
                  <li key={r.id} className={needsAttention(r) ? "cal-problem" : undefined}>
                    <b>{r.building}</b> · {r.wasteStream} · {r.fullnessPercent}%
                    {r.overflow && " · overflow"}{r.contamination !== "NONE" && ` · contamination ${r.contamination.toLowerCase().replace("_", " ")}`}
                    <small>{shortDate(r.collectionDate)} · {r.driverName}</small>
                  </li>
                ))}
              </ul>
              <a href={`/records?from=${day}&to=${day}`}>
                {details.pickups.length > PICKUP_LIMIT ? `See all ${details.pickups.length} in Records` : "Open in Records"} &rarr;
              </a>
            </>}

            <h3>Tasks due <small>{plural(details.tasks.length, "task")}</small></h3>
            {details.tasks.length === 0 ? <p className="cal-muted">No tasks due.</p> : (
              <ul className="cal-list">
                {details.tasks.map(t => (
                  <li key={t.id} className={`cal-task${t.done ? " task-done" : ""}${isOverdue(t) ? " cal-problem" : ""}`}>
                    <form action={toggleTask}>
                      <input type="hidden" name="id" value={t.id} />
                      <input type="hidden" name="done" value={String(!t.done)} />
                      <input type="hidden" name="returnTo" value={returnTo} />
                      <button type="submit" className="task-check" aria-label={t.done ? `Reopen "${t.title}"` : `Mark "${t.title}" done`}>{t.done ? "✓" : ""}</button>
                    </form>
                    <span>
                      <span className="task-title">{t.title}</span>
                      {(t.building || t.assignee) && <small>{[t.building, t.assignee && assigneeName(t.assignee)].filter(Boolean).join(" · ")}</small>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <p className="cal-links">
              <a href="/tasks">All tasks</a>
              {canEdit && day >= todayKey && <a href={`/tasks?due=${day}`}>Add a task due this day</a>}
            </p>

            <h3>Invoices <small>{plural(details.invoices.length, "invoice")}</small></h3>
            {details.invoices.length === 0 ? <p className="cal-muted">No invoices dated this day.</p> : <>
              <ul className="cal-list">
                {details.invoices.map(i => (
                  <li key={i.id}>
                    <b>{usd(i.amountUsd)}</b> · {i.building ?? CAMPUS_WIDE}{i.wasteStream && ` · ${i.wasteStream}`}
                    <small>{[i.invoiceNumber && `#${i.invoiceNumber}`, i.vendor].filter(Boolean).join(" · ") || "No invoice number"}</small>
                  </li>
                ))}
              </ul>
              <a href={`/cost?from=${day}&to=${day}#invoices`}>Open on the Cost page &rarr;</a>
            </>}
          </aside>
        )}
      </div>
    </main>
  );
}
