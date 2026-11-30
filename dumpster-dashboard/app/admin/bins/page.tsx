import { requireAdmin } from "@/lib/auth";
import { getLocations } from "@/lib/buildings";
import { db } from "@/lib/db";
import BinsSection, { type BinSort } from "../BinsSection";

export const metadata = { title: "Bins & QR Codes · Admin Panel" };

// /bins and the global search link here with ?q= and ?sort=&dir=.
export default async function AdminBinsPage({ searchParams }: {
  searchParams: Promise<{ error?: string; created?: string; deleted?: string; q?: string; sort?: string; dir?: string }>;
}) {
  // The layout's check alone isn't enough: Next.js renders the page alongside the layout.
  await requireAdmin();
  const sp = await searchParams;
  const sort: BinSort = { sort: sp.sort === "building" ? "building" : "code", dir: sp.dir === "desc" ? "desc" : "asc" };
  const orderBy = sort.sort === "building"
    ? [{ building: sort.dir }, { location: sort.dir }, { code: "asc" as const }]
    : [{ code: sort.dir }];
  const [bins, locations] = await Promise.all([db.bin.findMany({ orderBy }), getLocations()]);
  return (
    <BinsSection bins={bins} locations={locations} error={sp.error} created={sp.created} deleted={sp.deleted}
      q={sp.q?.trim().slice(0, 100) ?? ""} sort={sort} />
  );
}
