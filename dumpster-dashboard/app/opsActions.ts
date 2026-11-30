"use server";

import { redirect } from "next/navigation";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireAdmin, requireUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { getBuildingNames } from "@/lib/buildings";
import { parseInvoiceInput } from "@/lib/invoices";
import { parseTaskInput } from "@/lib/tasks";
import { scanRecentPickups } from "@/lib/autoTasks";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const fields = (f: FormData) => { const o: Record<string, unknown> = {}; f.forEach((v, k) => { o[k] = v; }); return o; };

// Back to the page (and filters) the form was on, with a banner flag. Only
// paths under `prefixes` are allowed so the form can't redirect off-site.
function back(form: FormData, prefixes: string[], flag?: [string, string], hash = ""): never {
  const r = str(form, "returnTo");
  const base = prefixes.some(p => r === p || r.startsWith(`${p}?`)) ? r : prefixes[0];
  const url = new URL(base, "http://x");
  for (const k of ["invoice", "invoiceError", "task", "taskError", "edit", "due", "scanned"]) url.searchParams.delete(k);
  if (flag) url.searchParams.set(...flag);
  redirect(`${url.pathname}${url.search}${hash}`);
}

// ---- Invoices (admin) ----

export async function createInvoice(form: FormData) {
  await requireAdmin();
  const parsed = parseInvoiceInput(fields(form), await getBuildingNames());
  if ("error" in parsed) back(form, ["/cost"], ["invoiceError", parsed.error], "#invoices");
  const invoice = await db.invoice.create({ data: parsed.data });
  await audit("invoice.create", { target: `invoice #${invoice.id}`, detail: { amountUsd: invoice.amountUsd, building: invoice.building } });
  back(form, ["/cost"], ["invoice", "added"], "#invoices");
}

export async function deleteInvoice(form: FormData) {
  await requireAdmin();
  const id = Number(str(form, "id")) || -1;
  const { count } = await db.invoice.deleteMany({ where: { id } });
  if (count) await audit("invoice.delete", { target: `invoice #${id}` });
  back(form, ["/cost"], ["invoice", "deleted"], "#invoices");
}

// ---- Tasks: admins manage, any staff member can tick one off ----

const TASK_PAGES = ["/tasks", "/calendar"];

export async function createTask(form: FormData) {
  await requireAdmin();
  const parsed = await parseTaskInput(fields(form), false);
  if ("error" in parsed) back(form, TASK_PAGES, ["taskError", parsed.error]);
  const task = await db.task.create({ data: parsed.data as Prisma.TaskUncheckedCreateInput });
  await audit("task.create", { target: `task #${task.id}`, detail: { title: task.title } });
  back(form, TASK_PAGES, ["task", "added"]);
}

export async function updateTask(form: FormData) {
  await requireAdmin();
  const id = Number(str(form, "id"));
  const task = Number.isInteger(id) ? await db.task.findUnique({ where: { id } }) : null;
  if (!task) back(form, TASK_PAGES, ["taskError", "That task no longer exists."]);
  const parsed = await parseTaskInput(fields(form), false, task);
  if ("error" in parsed) back(form, TASK_PAGES, ["taskError", parsed.error]);
  await db.task.update({ where: { id }, data: parsed.data });
  await audit("task.update", { target: `task #${id}`, detail: { title: task!.title } });
  back(form, TASK_PAGES, ["task", "saved"]);
}

export async function toggleTask(form: FormData) {
  await requireUser();
  const done = str(form, "done") === "true";
  const id = Number(str(form, "id")) || -1;
  const { count } = await db.task.updateMany({ where: { id }, data: { done, doneAt: done ? new Date() : null } });
  if (count) await audit(done ? "task.done" : "task.reopen", { target: `task #${id}` });
  back(form, TASK_PAGES);
}

export async function deleteTask(form: FormData) {
  await requireAdmin();
  const id = Number(str(form, "id")) || -1;
  const { count } = await db.task.deleteMany({ where: { id } });
  if (count) await audit("task.delete", { target: `task #${id}` });
  back(form, TASK_PAGES, ["task", "deleted"]);
}

// Runs the auto-task rules over recent pickups (e.g. after a CSV import, or
// pickups logged before the rules existed). Safe to run again.
export async function scanPickupsForTasks(form: FormData) {
  await requireAdmin();
  const days = [7, 30, 90].includes(Number(str(form, "days"))) ? Number(str(form, "days")) : 30;
  const r = await scanRecentPickups(days);
  await audit("task.auto.scan", { detail: { days, ...r } });
  back(form, TASK_PAGES, ["scanned", `${r.pickups}.${r.created}.${r.updated}.${r.resolved}`]);
}
