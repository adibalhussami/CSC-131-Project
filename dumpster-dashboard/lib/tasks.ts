import type { Prisma, TaskPriority, UserRole } from "@prisma/client";
import { db } from "@/lib/db";
import { getBuildingNames } from "@/lib/buildings";
import { dayKey, parseDay } from "@/lib/time";

export type TaskStatus = "open" | "done" | "all";
export const parseTaskStatus = (v: unknown): TaskStatus => (v === "done" || v === "all" ? v : "open");

// Only the fields safe to show; never password or PIN hashes.
const assigneeSelect = { id: true, username: true, displayName: true, role: true } as const;
export const taskInclude = { assignee: { select: assigneeSelect } } satisfies Prisma.TaskInclude;
export type TaskWithAssignee = Prisma.TaskGetPayload<{ include: typeof taskInclude }>;
type Assignee = { username: string; displayName: string | null; role: UserRole };

// Staff added on the Admin Panel have a full name too; older staff accounts only have a username.
export const assigneeName = (u: Assignee) => u.displayName?.trim() || u.username;

export const startOfToday = () => parseDay(dayKey(new Date()))!;

// Campus day -> "Tue, Dec 1".
export function shortDay(d: Date) {
  const [y, m, day] = dayKey(d).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, day)).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
}
export const isOverdue = (t: { done: boolean; dueDate: Date | null }, today = startOfToday()) =>
  !t.done && !!t.dueDate && t.dueDate < today;

// Whole campus days from today to the due date: 0 today, 1 tomorrow, -3 three days overdue.
export function daysUntil(due: Date, today = startOfToday()) {
  const [a, b] = [dayKey(today), dayKey(due)].map(k => { const [y, m, d] = k.split("-").map(Number); return Date.UTC(y, m - 1, d); });
  return Math.round((b - a) / 86_400_000);
}

// "Due today", "Due tomorrow", "Due in 4 days", "1 day overdue", or the date when it's far off.
export function dueLabel(due: Date, today = startOfToday()) {
  const n = daysUntil(due, today);
  if (n < 0) return `${-n} day${n === -1 ? "" : "s"} overdue`;
  if (n === 0) return "Due today";
  if (n === 1) return "Due tomorrow";
  if (n < 7) return `Due in ${n} days`;
  return `Due ${shortDay(due)}`;
}

export type TaskSource = "auto" | "manual";
export const parseTaskSource = (v: unknown): TaskSource | undefined => (v === "auto" || v === "manual" ? v : undefined);
export const PRIORITIES = ["HIGH", "NORMAL", "LOW"] as const satisfies readonly TaskPriority[];
export const PRIORITY_LABEL: Record<TaskPriority, string> = { HIGH: "High", NORMAL: "Normal", LOW: "Low" };

// assigneeId: a user id, "none" for unassigned, or undefined for everyone.
// source: "auto" = created from pickups (lib/autoTasks.ts), "manual" = typed in.
export function listTasks(status: TaskStatus, building?: string, assigneeId?: number | "none", source?: TaskSource) {
  return db.task.findMany({
    where: {
      done: status === "all" ? undefined : status === "done",
      building,
      assigneeId: assigneeId === "none" ? null : assigneeId,
      autoRule: source === "auto" ? { not: null } : source === "manual" ? null : undefined,
    },
    include: taskInclude,
    // Enum order is LOW, NORMAL, HIGH, so desc puts high priority first.
    orderBy: status === "done"
      ? [{ doneAt: { sort: "desc", nulls: "last" } }, { id: "desc" }]
      : [{ done: "asc" }, { priority: "desc" }, { dueDate: { sort: "asc", nulls: "last" } }, { id: "desc" }],
  });
}

// Staff by username, active drivers by name.
export function assigneeOptions() {
  return db.user.findMany({
    where: { OR: [{ role: { not: "DRIVER" } }, { active: true }] },
    select: assigneeSelect,
    orderBy: [{ role: "asc" }, { username: "asc" }],
  });
}

const text = (v: unknown, max: number) => (typeof v === "string" || typeof v === "number" ? String(v).trim().slice(0, max) : "");

// Validates a create (every field) or a partial update (only fields present
// in `raw`). Works for form fields and JSON bodies. `current` lets an edit keep
// a building an admin has since removed from the list.
export async function parseTaskInput(raw: Record<string, unknown>, partial: boolean, current?: { building: string | null }):
  Promise<{ data: Prisma.TaskUncheckedUpdateInput & { title?: string } } | { error: string }> {
  const has = (k: string) => !partial || k in raw;
  const data: Prisma.TaskUncheckedUpdateInput & { title?: string } = {};

  if (has("title")) {
    const title = text(raw.title, 200);
    if (!title) return { error: "Title is required." };
    data.title = title;
  }
  if (has("notes")) data.notes = text(raw.notes, 2000) || null;
  if (partial ? "priority" in raw : raw.priority !== undefined) {
    const p = text(raw.priority, 10).toUpperCase() || "NORMAL";
    if (!(PRIORITIES as readonly string[]).includes(p)) return { error: "priority must be LOW, NORMAL or HIGH." };
    data.priority = p as TaskPriority;
  }
  if (has("dueDate")) {
    const s = text(raw.dueDate, 10);
    const due = s ? parseDay(s) : null;
    if (s && !due) return { error: "dueDate must be YYYY-MM-DD." };
    data.dueDate = due;
  }
  if (has("building")) {
    const b = text(raw.building, 120) || null;
    if (b && b !== current?.building && !(await getBuildingNames()).includes(b)) return { error: "Unknown building." };
    data.building = b;
  }
  if (has("assigneeId")) {
    const s = text(raw.assigneeId, 12);
    const id = s ? Number(s) : null;
    if (id !== null && (!Number.isInteger(id) || !(await db.user.findUnique({ where: { id }, select: { id: true } })))) {
      return { error: "Unknown assignee." };
    }
    data.assigneeId = id;
  }
  if (partial && "done" in raw) {
    if (typeof raw.done !== "boolean") return { error: "done must be true or false." };
    data.done = raw.done;
    data.doneAt = raw.done ? new Date() : null;
  }
  return { data };
}

export function serializeTask(t: TaskWithAssignee) {
  return {
    ...t,
    dueDate: t.dueDate ? dayKey(t.dueDate) : null,
    doneAt: t.doneAt?.toISOString() ?? null,
    createdAt: t.createdAt.toISOString(),
    overdue: isOverdue(t),
    assignee: t.assignee && { ...t.assignee, name: assigneeName(t.assignee) },
  };
}
