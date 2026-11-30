import type { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { apiAuth, apiError, auditApi, jsonBody, searchParamsOf } from "@/lib/apiAuth";
import { db } from "@/lib/db";
import { listTasks, parseTaskInput, parseTaskStatus, serializeTask, taskInclude } from "@/lib/tasks";

// ?status=open (default) | done | all, optional ?building=
export async function GET(req: Request) {
  const auth = await apiAuth(req, "read");
  if (auth.error) return auth.error;
  const sp = searchParamsOf(req);
  if (sp.status && !["open", "done", "all"].includes(sp.status)) return apiError(400, "status must be open, done or all.");
  const tasks = await listTasks(parseTaskStatus(sp.status), sp.building?.trim() || undefined);
  return NextResponse.json({ tasks: tasks.map(serializeTask) });
}

export async function POST(req: Request) {
  const auth = await apiAuth(req, "write");
  if (auth.error) return auth.error;
  const { body, error } = await jsonBody(req);
  if (error) return error;
  const parsed = await parseTaskInput(body, false);
  if ("error" in parsed) return apiError(400, parsed.error);
  const task = await db.task.create({ data: parsed.data as Prisma.TaskUncheckedCreateInput, include: taskInclude });
  await auditApi(auth.actor, "api.task.create", { target: `task:${task.id}`, detail: { title: task.title } });
  return NextResponse.json({ task: serializeTask(task) }, { status: 201 });
}
