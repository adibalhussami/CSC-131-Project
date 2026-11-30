import { NextResponse } from "next/server";
import { apiAuth, apiError, auditApi, jsonBody, parseId } from "@/lib/apiAuth";
import { db } from "@/lib/db";
import { parseTaskInput, serializeTask, taskInclude } from "@/lib/tasks";

const FIELDS = ["title", "notes", "dueDate", "building", "priority", "assigneeId", "done"];

// Partial update of any fields, by any staff member or the API key.
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await apiAuth(req, "write");
  if (auth.error) return auth.error;
  const id = parseId((await params).id);
  if (!id) return apiError(400, "Invalid id.");
  const { body, error } = await jsonBody(req);
  if (error) return error;

  const keys = Object.keys(body);
  const unknown = keys.filter(k => !FIELDS.includes(k));
  if (unknown.length) return apiError(400, `Unknown field(s): ${unknown.join(", ")}.`);
  if (!keys.length) return apiError(400, `Send at least one of: ${FIELDS.join(", ")}.`);

  const task = await db.task.findUnique({ where: { id } });
  if (!task) return apiError(404, "Task not found.");
  const parsed = await parseTaskInput(body, true, task);
  if ("error" in parsed) return apiError(400, parsed.error);
  const updated = await db.task.update({ where: { id }, data: parsed.data, include: taskInclude });
  await auditApi(auth.actor, "api.task.update", { target: `task:${id}`, detail: { fields: keys } });
  return NextResponse.json({ task: serializeTask(updated) });
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await apiAuth(req, "write");
  if (auth.error) return auth.error;
  const id = parseId((await params).id);
  if (!id) return apiError(400, "Invalid id.");
  const { count } = await db.task.deleteMany({ where: { id } });
  if (count) await auditApi(auth.actor, "api.task.delete", { target: `task:${id}` });
  return count ? NextResponse.json({ deleted: id }) : apiError(404, "Task not found.");
}
