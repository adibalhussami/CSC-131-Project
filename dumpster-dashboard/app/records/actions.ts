"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";

// Only ever send people back to the records list itself.
function backTo(raw: FormDataEntryValue | null) {
  const s = typeof raw === "string" ? raw : "";
  return /^\/records(\?|$)/.test(s) ? s : "/records";
}

function withParam(url: string, key: string, value: string) {
  const [path, query = ""] = url.split("?");
  const p = new URLSearchParams(query);
  ["deleted", "deleteError"].forEach(k => p.delete(k));
  p.set(key, value);
  return `${path}?${p}`;
}

// Bulk delete from the records table, and single delete from a record's page.
// The form must carry a ticked "confirm" box; there's no browser confirm() dialog.
export async function deleteRecords(form: FormData) {
  await requireUser();
  const returnTo = backTo(form.get("returnTo"));
  const ids = [...new Set(form.getAll("ids").map(v => Number(v)))].filter(n => Number.isInteger(n) && n > 0).slice(0, 500);
  if (!ids.length) redirect(withParam(returnTo, "deleteError", "none"));
  if (form.get("confirm") !== "yes") redirect(withParam(returnTo, "deleteError", "confirm"));
  const { count } = await db.pickupRecord.deleteMany({ where: { id: { in: ids } } });
  redirect(withParam(returnTo, "deleted", String(count)));
}
