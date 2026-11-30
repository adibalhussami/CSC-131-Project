import { NextResponse } from "next/server";
import { apiAuth, apiError, auditApi, parseId } from "@/lib/apiAuth";
import { db } from "@/lib/db";

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await apiAuth(req, "write");
  if (auth.error) return auth.error;
  const id = parseId((await params).id);
  if (!id) return apiError(400, "Invalid id.");
  const { count } = await db.invoice.deleteMany({ where: { id } });
  if (count) await auditApi(auth.actor, "api.invoice.delete", { target: `invoice:${id}` });
  return count ? NextResponse.json({ deleted: id }) : apiError(404, "Invoice not found.");
}
