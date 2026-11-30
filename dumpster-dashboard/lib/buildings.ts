import { db } from "@/lib/db";
import { LOCATIONS, type LocationOption } from "@/lib/catalog";
import { LOCATION_COORDS, type GeoPoint } from "@/lib/geo";

// The live list of collection points: the built-in catalog (lib/catalog.ts)
// minus any an admin removed, plus any an admin added (Settings > Buildings).
// Use this instead of LOCATIONS / BUILDINGS anywhere the list is shown.
export type ActiveLocation = LocationOption & { custom: boolean; customId?: number; geo?: GeoPoint };

export async function getLocations(): Promise<ActiveLocation[]> {
  const [removed, custom] = await Promise.all([
    db.removedBuilding.findMany({ select: { location: true } }),
    db.customBuilding.findMany({ orderBy: [{ building: "asc" }, { location: "asc" }] }),
  ]);
  const gone = new Set(removed.map(r => r.location));
  return [
    ...LOCATIONS.filter(l => !gone.has(l.location)).map(l => ({ ...l, custom: false, geo: LOCATION_COORDS[l.location] })),
    ...custom.map(c => ({
      building: c.building, location: c.location, custom: true, customId: c.id,
      geo: c.latitude != null && c.longitude != null ? { lat: c.latitude, lng: c.longitude } : undefined,
    })),
  ];
}

export async function getBuildingNames(): Promise<string[]> {
  return [...new Set((await getLocations()).map(l => l.building))].sort();
}

export const findLocation = async (location: string) => (await getLocations()).find(l => l.location === location);

// Built-in catalog entries an admin removed, so Settings can offer to restore them.
export async function getRemovedCatalogLocations(): Promise<LocationOption[]> {
  const gone = new Set((await db.removedBuilding.findMany({ select: { location: true } })).map(r => r.location));
  return LOCATIONS.filter(l => gone.has(l.location));
}

export const isCatalogLocation = (location: string) => LOCATIONS.some(l => l.location === location);
