import { isStaff, requireUser } from "@/lib/auth";
import { getBuildingNames } from "@/lib/buildings";
import { db } from "@/lib/db";
import type { SearchParams } from "@/lib/records";
import {
  assigneeName, assigneeOptions, daysUntil, dueLabel, listTasks, parseTaskSource, parseTaskStatus, PRIORITIES, PRIORITY_LABEL, shortDay, startOfToday, taskInclude, type TaskWithAssignee,
} from "@/lib/tasks";
import { dayKey, parseDay } from "@/lib/time";
import { createTask, deleteTask, scanPickupsForTasks, toggleTask, updateTask } from "../opsActions";
import { RULE_LABEL } from "@/lib/autoTasks";
import ConfirmButton from "../admin/ConfirmButton";
import Flash from "../admin/Flash";
import "../admin/admin.css";
import "./tasks.css";

export const metadata = { title: "Tasks" };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() || undefined;
const FLAGS: Record<string, string> = { added: "Task added.", saved: "Task saved.", deleted: "Task deleted." };

type Option = { id: number; username: string; displayName: string | null; role: string };

function AssigneeOptions({ assignees }: { assignees: Option[] }) {
  const staff = assignees.filter(a => a.role !== "DRIVER");
  const drivers = assignees.filter(a => a.role === "DRIVER");
  return (
    <>
      {staff.length > 0 && <optgroup label="Staff">{staff.map(a => <option key={a.id} value={a.id}>{a.username}</option>)}</optgroup>}
      {drivers.length > 0 && <optgroup label="Drivers">{drivers.map(a => <option key={a.id} value={a.id}>{a.displayName ?? a.username}</option>)}</optgroup>}
    </>
  );
}

function TaskForm({ task, buildings, assignees, returnTo, defaultDue }: {
  task?: TaskWithAssignee; buildings: string[]; assignees: Option[]; returnTo: string; defaultDue?: string;
}) {
  // Keep a building that has since been removed from the list selectable on edit.
  const buildingList = task?.building && !buildings.includes(task.building) ? [task.building, ...buildings] : buildings;
  return (
    <form className="record-form task-form" action={task ? updateTask : createTask}>
      <input type="hidden" name="returnTo" value={returnTo} />
      {task && <input type="hidden" name="id" value={task.id} />}
      <div className="task-form-title">
        <label htmlFor="task-title">Title</label>
        <input id="task-title" name="title" required maxLength={200} defaultValue={task?.title} placeholder="e.g. Replace broken lid at Alpine Hall" />
      </div>
      <div>
        <label htmlFor="task-due">Due date</label>
        <input id="task-due" name="dueDate" type="date" defaultValue={task?.dueDate ? dayKey(task.dueDate) : defaultDue} />
      </div>
      <div>
        <label htmlFor="task-building">Building</label>
        <select id="task-building" name="building" defaultValue={task?.building ?? ""}>
          <option value="">None / campus-wide</option>
          {buildingList.map(b => <option key={b} value={b}>{b}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor="task-assignee">Assigned to</label>
        <select id="task-assignee" name="assigneeId" defaultValue={task?.assigneeId ?? ""}>
          <option value="">Unassigned</option>
          {task?.assignee && !assignees.some(a => a.id === task.assigneeId) && (
            <option value={task.assignee.id}>{assigneeName(task.assignee)}</option>
          )}
          <AssigneeOptions assignees={assignees} />
        </select>
      </div>
      <div>
        <label htmlFor="task-priority">Priority</label>
        <select id="task-priority" name="priority" defaultValue={task?.priority ?? "NORMAL"}>
          {PRIORITIES.map(p => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
        </select>
      </div>
      <div className="task-form-notes">
        <label htmlFor="task-notes">Notes</label>
        <textarea id="task-notes" name="notes" rows={3} maxLength={2000} defaultValue={task?.notes ?? ""} />
      </div>
      <div className="task-form-actions">
        <button className="btn" type="submit">{task ? "Save Task" : "Add Task"}</button>
        {task && <a className="btn btn-secondary" href={returnTo}>Cancel</a>}
      </div>
    </form>
  );
}

export default async function TasksPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const session = await requireUser();
  // Every staff member can manage tasks; only the Admin Panel is admin-only.
  const canEdit = isStaff(session);
  const sp = await searchParams;
  const status = parseTaskStatus(one(sp.status));
  const editId = canEdit ? Number(one(sp.edit)) : NaN;
  const due = one(sp.due);
  const defaultDue = parseDay(due) ? due : undefined;
  const building = one(sp.building)?.slice(0, 120);
  const assigneeParam = one(sp.assignee);
  const source = parseTaskSource(one(sp.source));
  const assignee: number | "none" | undefined = assigneeParam === "none" ? "none"
    : assigneeParam === "me" && session.uid ? session.uid
    : Number.isInteger(Number(assigneeParam)) && Number(assigneeParam) > 0 ? Number(assigneeParam) : undefined;

  const [tasks, counts, buildings, assignees, editing] = await Promise.all([
    listTasks(status, building, assignee, source),
    db.task.groupBy({ by: ["done"], _count: true }),
    getBuildingNames(),
    assigneeOptions(),
    Number.isInteger(editId) ? db.task.findUnique({ where: { id: editId }, include: taskInclude }) : Promise.resolve(null),
  ]);
  const today = startOfToday();
  const openCount = counts.find(c => !c.done)?._count ?? 0;
  const doneCount = counts.find(c => c.done)?._count ?? 0;
  const [overdueCount, autoOpen] = await Promise.all([
    db.task.count({ where: { done: false, dueDate: { lt: today } } }),
    db.task.count({ where: { done: false, autoRule: { not: null } } }),
  ]);
  const scanned = one(sp.scanned)?.split(".").map(Number);

  // Status tabs, filters and form redirects all keep the current filters.
  const query = (over: Record<string, string | undefined>) => {
    const q = new URLSearchParams();
    const merged = { status: status === "open" ? undefined : status, building, assignee: assigneeParam, source, ...over };
    Object.entries(merged).forEach(([k, v]) => { if (v) q.set(k, v); });
    const s = q.toString();
    return `/tasks${s ? `?${s}` : ""}`;
  };
  const returnTo = query({});
  const filtered = !!building || assignee !== undefined || !!source;
  const error = canEdit ? one(sp.taskError) : undefined;
  const flag = canEdit ? FLAGS[one(sp.task) ?? ""] : undefined;

  return (
    <main>
      <h1 className="page-title">Tasks</h1>
      <p className="page-intro">
        Follow-ups for the waste team, like repairs, bin swaps or calls to the hauler. Tasks with a due date also
        show on the <a href="/calendar">calendar</a>. Tasks marked <b>Auto</b> are created from what drivers report on pickups (maintenance issues, missed pickups, overflows, heavy contamination and problem comments); repeat reports update the same task. Anyone on staff can add, edit and complete tasks.
      </p>
      <Flash message={flag} clear={["task"]} />
      <Flash message={error?.slice(0, 120)} tone="error" clear={["taskError"]} />
      <Flash message={scanned && scanned.length === 4 ? `Checked ${scanned[0]} pickups: ${scanned[1]} new task${scanned[1] === 1 ? "" : "s"}, ${scanned[2]} updated, ${scanned[3]} closed automatically.` : undefined} clear={["scanned"]} />

      {canEdit && (
        <form action={scanPickupsForTasks} className="card task-autoscan">
          <input type="hidden" name="returnTo" value={returnTo} />
          <div>
            <b>Auto-tasks from pickups</b>
            <p className="settings-help">{autoOpen} open auto-created task{autoOpen === 1 ? "" : "s"}. New pickups create tasks automatically; scan to catch up on older or imported pickups.</p>
          </div>
          <select name="days" defaultValue="30" aria-label="How far back to scan">
            <option value="7">Last 7 days</option>
            <option value="30">Last 30 days</option>
            <option value="90">Last 90 days</option>
          </select>
          <button className="btn btn-secondary btn-small" type="submit">Scan pickups</button>
        </form>
      )}

      {canEdit && (editing
        ? <section className="card task-form-card"><h2>Edit Task</h2><TaskForm task={editing} buildings={buildings} assignees={assignees} returnTo={returnTo} /></section>
        : (
          <section className="card task-form-card">
            <form action={createTask} className="task-quick-add">
              <input type="hidden" name="returnTo" value={returnTo} />
              <input name="title" required maxLength={200} placeholder="Add a task, e.g. Call hauler about missed Tuesday pickup"
                aria-label="New task title" autoComplete="off" />
              <input name="dueDate" type="date" aria-label="Due date (optional)" defaultValue={defaultDue} />
              {building && <input type="hidden" name="building" value={building} />}
              {typeof assignee === "number" && <input type="hidden" name="assigneeId" value={assignee} />}
              <button className="btn" type="submit">Add</button>
            </form>
            <details className="task-more" open={!!error || !!defaultDue}>
              <summary>More options (building, assignee, notes)</summary>
              <TaskForm buildings={buildings} assignees={assignees} returnTo={returnTo} defaultDue={defaultDue} />
            </details>
          </section>
        ))}

      <div className="task-tabs">
        <nav className="task-status-tabs" aria-label="Task status">
          {([["open", `Open (${openCount})`], ["done", `Done (${doneCount})`], ["all", `All (${openCount + doneCount})`]] as const).map(([s, label]) => (
            <a key={s} href={query({ status: s === "open" ? undefined : s })} className={`btn btn-small ${s === status ? "" : "btn-secondary"}`}
              aria-current={s === status ? "page" : undefined}>{label}</a>
          ))}
          {overdueCount > 0 && <span className="task-overdue-count">{overdueCount} overdue</span>}
        </nav>
        <form className="task-filters" action="/tasks" method="get" aria-label="Filter tasks">
          {status !== "open" && <input type="hidden" name="status" value={status} />}
          <select name="assignee" defaultValue={assigneeParam ?? ""} aria-label="Assignee">
            <option value="">Anyone</option>
            {session.uid && <option value="me">Assigned to me</option>}
            <option value="none">Unassigned</option>
            <AssigneeOptions assignees={assignees} />
          </select>
          <select name="source" defaultValue={source ?? ""} aria-label="Source">
            <option value="">Auto and manual</option>
            <option value="auto">Auto-created</option>
            <option value="manual">Added by hand</option>
          </select>
          <select name="building" defaultValue={building ?? ""} aria-label="Building">
            <option value="">All buildings</option>
            {buildings.map(b => <option key={b} value={b}>{b}</option>)}
          </select>
          <button className="btn btn-small btn-secondary" type="submit">Filter</button>
          {filtered && <a className="btn btn-small btn-secondary" href={query({ building: undefined, assignee: undefined, source: undefined })}>Clear</a>}
        </form>
      </div>

      {tasks.length === 0
        ? <p className="card empty-state">
            {filtered ? "No tasks match these filters." : status === "done" ? "No finished tasks yet." : status === "open" ? "Nothing open. Nice work." : "No tasks yet."}
          </p>
        : (
          <ul className="task-list">
            {tasks.map(t => {
              const days = t.dueDate && !t.done ? daysUntil(t.dueDate, today) : null;
              const tone = days === null ? "" : days < 0 ? " task-chip-overdue" : days <= 1 ? " task-chip-soon" : "";
              return (
                <li key={t.id} className={`card task-item${t.done ? " task-done" : ""}${days !== null && days < 0 ? " task-overdue" : ""}`}>
                  <form action={toggleTask} className="task-toggle">
                    <input type="hidden" name="id" value={t.id} />
                    <input type="hidden" name="done" value={String(!t.done)} />
                    <input type="hidden" name="returnTo" value={returnTo} />
                    <button type="submit" className="task-check" aria-label={t.done ? `Reopen "${t.title}"` : `Mark "${t.title}" done`}>
                      {t.done ? "✓" : ""}
                    </button>
                  </form>
                  <div className="task-body">
                    <div className="task-title">{t.title}</div>
                    <div className="task-meta">
                      {t.priority !== "NORMAL" && <span className={`task-chip task-priority-${t.priority.toLowerCase()}`}>{PRIORITY_LABEL[t.priority]} priority</span>}
                      {t.autoRule && <span className="task-chip task-chip-auto" title="Created automatically from a pickup">Auto · {RULE_LABEL[t.autoRule] ?? t.autoRule}</span>}
                      {t.dueDate && (
                        <span className={`task-chip${tone}`} title={shortDay(t.dueDate)}>
                          {t.done ? `Due ${shortDay(t.dueDate)}` : dueLabel(t.dueDate, today)}
                        </span>
                      )}
                      {t.building && <a className="task-chip" href={query({ building: t.building })}>{t.building}</a>}
                      {t.assignee && <a className="task-chip" href={query({ assignee: String(t.assignee.id) })}>{assigneeName(t.assignee)}</a>}
                      {t.done && t.doneAt && <span className="task-chip">Done {shortDay(t.doneAt)}</span>}
                      {t.recordId && <a className="task-chip" href={`/records/${t.recordId}`}>View pickup →</a>}
                    </div>
                    {t.notes && <p className="task-notes">{t.notes}</p>}
                  </div>
                  {canEdit && (
                    <div className="row-actions task-actions">
                      <a className="btn btn-secondary btn-small" href={`${returnTo}${returnTo.includes("?") ? "&" : "?"}edit=${t.id}`}>Edit</a>
                      <form action={deleteTask}>
                        <input type="hidden" name="id" value={t.id} />
                        <input type="hidden" name="returnTo" value={returnTo} />
                        <ConfirmButton label="Delete" question="Delete this task?" />
                      </form>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
    </main>
  );
}
