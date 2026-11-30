import { getSession, isStaff } from "@/lib/auth";
import { db } from "@/lib/db";

// Overflow photos from the pickup form. Staff only; photos never change once
// saved, so the browser may cache them (privately) for a day.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isStaff(await getSession())) return new Response("Not found", { status: 404 });
  const id = Number((await params).id);
  const photo = Number.isInteger(id) && id > 0
    ? await db.pickupPhoto.findUnique({ where: { id }, select: { mimeType: true, data: true } })
    : null;
  if (!photo) return new Response("Not found", { status: 404 });
  return new Response(photo.data, {
    headers: {
      "Content-Type": photo.mimeType,
      "Content-Length": String(photo.data.byteLength),
      "Cache-Control": "private, max-age=86400, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": `inline; filename="pickup-photo-${id}.${photo.mimeType.split("/")[1]}"`,
    },
  });
}
