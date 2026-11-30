import type { PickupRecord, WasteStream } from "@prisma/client";
import { describe, expect, it } from "vitest";
import { BUILDING_BY_LOCATION, SERVICE_LEVELS } from "@/lib/catalog";
import { computeCostMetrics, rankBuildingsByCost, type CostByBuildingRow } from "@/lib/costMetrics";

const RATES: Record<WasteStream, number> = { LANDFILL: 100, RECYCLING: 50, ORGANICS: 25 };

// A catalog location with a scheduled LANDFILL service, read from the catalog
// so the test doesn't break when service levels are edited.
const LOCATION = Object.keys(SERVICE_LEVELS).find(l => SERVICE_LEVELS[l].LANDFILL && BUILDING_BY_LOCATION[l])!;
const BUILDING = BUILDING_BY_LOCATION[LOCATION];
const LEVEL = SERVICE_LEVELS[LOCATION].LANDFILL!;

let nextId = 1;
const rec = (over: Partial<PickupRecord>): PickupRecord => ({
  id: nextId++, collectionDate: new Date("2026-10-05T18:00:00Z"), building: BUILDING, location: LOCATION, binId: null,
  driverName: "Laura", driverId: null, wasteStream: "LANDFILL", fullnessPercent: 90, contamination: "NONE", overflow: false,
  comments: null, containerSize: null, serviceCompleted: true, serviceNotCompletedReason: null, maintenanceIssue: false,
  maintenanceNotes: null, isDemo: false,
  ...over,
} as PickupRecord);

describe("computeCostMetrics", () => {
  const week = { building: BUILDING, wasteStream: "LANDFILL" as const, from: "2026-10-05", to: "2026-10-11" };

  it("scales the weekly schedule to the filtered range", () => {
    const m = computeCostMetrics([], week, RATES);
    expect(m.weeks).toBe(1);
    const row = m.costByBuilding.find(r => r.building === BUILDING && r.wasteStream === "LANDFILL")!;
    expect(row.scheduledPickupsPerWeek).toBeGreaterThanOrEqual(LEVEL.pickupsPerWeek);
    expect(row.scheduledCost).toBeCloseTo(row.scheduledPickups * RATES.LANDFILL);
    expect(m.totalActualCost).toBe(0);
    expect(m.estimatedSavings).toBe(m.totalScheduledCost);

    const two = computeCostMetrics([], { ...week, to: "2026-10-18" }, RATES);
    expect(two.weeks).toBe(2);
    expect(two.totalScheduledCost).toBeCloseTo(m.totalScheduledCost * 2);
  });

  it("only includes rows matching the filter", () => {
    const m = computeCostMetrics([], week, RATES);
    expect(m.costByBuilding.every(r => r.building === BUILDING && r.wasteStream === "LANDFILL")).toBe(true);
  });

  it("costs actual pickups and flags ones under 50% full as unnecessary", () => {
    const records = [rec({ fullnessPercent: 90 }), rec({ fullnessPercent: 30 }), rec({ fullnessPercent: 10 })];
    const m = computeCostMetrics(records, week, RATES);
    expect(m.totalActualCost).toBe(300);
    expect(m.actualCostByStream.LANDFILL).toBe(300);
    expect(m.unnecessaryPickupCount).toBe(2);
    expect(m.unnecessaryPickupCost).toBe(200);
    expect(m.estimatedSavings).toBeCloseTo(m.totalScheduledCost - 300);
  });

  it("keeps pickups at unscheduled locations in the totals", () => {
    const off = rec({ building: "Pop-up Event", location: "POP-UP EVENT LOT", wasteStream: "RECYCLING" });
    const m = computeCostMetrics([off], { from: "2026-10-05", to: "2026-10-11" }, RATES);
    const row = m.costByBuilding.find(r => r.building === "Pop-up Event")!;
    expect(row).toMatchObject({ actualPickups: 1, actualCost: 50, scheduledPickups: 0, scheduledCost: 0 });
  });

  it("falls back to the records' own span when no dates are set", () => {
    const records = [
      rec({ collectionDate: new Date("2026-10-01T18:00:00Z") }),
      rec({ collectionDate: new Date("2026-10-14T18:00:00Z") }),
    ];
    expect(computeCostMetrics(records, {}, RATES).weeks).toBe(2);
    expect(computeCostMetrics([], {}, RATES).weeks).toBe(1);
  });
});

describe("rankBuildingsByCost", () => {
  const row = (building: string, wasteStream: WasteStream, actualCost: number, scheduledCost = 0): CostByBuildingRow => ({
    building, wasteStream, containerQty: 1, scheduledPickupsPerWeek: 1, scheduledPickups: 1, actualPickups: 1, scheduledCost, actualCost,
  });

  it("sums streams per building, sorts by actual cost and computes shares", () => {
    const ranked = rankBuildingsByCost([row("B", "LANDFILL", 100), row("A", "LANDFILL", 50), row("A", "RECYCLING", 25), row("C", "ORGANICS", 25)]);
    expect(ranked.map(r => r.building)).toEqual(["B", "A", "C"]);
    expect(ranked[1]).toMatchObject({ actualPickups: 2, actualCost: 75 });
    expect(ranked.reduce((s, r) => s + r.share, 0)).toBeCloseTo(1);
    expect(ranked[0].share).toBeCloseTo(0.5);
  });

  it("has zero shares when nothing was spent", () => {
    expect(rankBuildingsByCost([row("A", "LANDFILL", 0, 10)])[0].share).toBe(0);
  });
});
