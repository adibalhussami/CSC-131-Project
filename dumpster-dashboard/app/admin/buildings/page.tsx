import { requireAdmin } from "@/lib/auth";
import { getLocations, getRemovedCatalogLocations } from "@/lib/buildings";
import { db } from "@/lib/db";
import BuildingsSection from "../BuildingsSection";

export const metadata = { title: "Buildings · Admin Panel" };

export default async function AdminBuildingsPage({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string; q?: string }> }) {
  // The layout's check alone isn't enough: Next.js renders the page alongside the layout.
  await requireAdmin();
  const sp = await searchParams;
  const [locations, removed, bins] = await Promise.all([
    getLocations(), getRemovedCatalogLocations(), db.bin.findMany({ select: { location: true } }),
  ]);
  const binCounts = new Map<string, number>();
  bins.forEach(b => binCounts.set(b.location, (binCounts.get(b.location) ?? 0) + 1));
  return <BuildingsSection locations={locations} removed={removed} binCounts={binCounts} error={sp.error} saved={sp.saved} q={sp.q?.trim().slice(0, 100)} />;
}
