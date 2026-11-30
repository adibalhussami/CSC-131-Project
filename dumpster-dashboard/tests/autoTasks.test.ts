import { describe, expect, it } from "vitest";
import type { PickupRecord } from "@prisma/client";
import { classifyComment, draftsForPickup } from "@/lib/autoTasks";

const pickup = (over: Partial<PickupRecord> = {}): PickupRecord => ({
  id: 1,
  collectionDate: new Date("2026-11-20T18:00:00Z"),
  building: "Alpine Hall",
  location: "ALPINE",
  binId: null,
  driverName: "Laura",
  driverId: null,
  wasteStream: "LANDFILL",
  fullnessPercent: 50,
  contamination: "NONE",
  overflow: false,
  comments: null,
  containerSize: "6YD",
  serviceCompleted: true,
  serviceNotCompletedReason: null,
  maintenanceIssue: false,
  maintenanceNotes: null,
  isDemo: false,
  ...over,
});

describe("classifyComment", () => {
  it("ignores empty and routine comments", () => {
    expect(classifyComment(null)).toBeNull();
    expect(classifyComment("   ")).toBeNull();
    expect(classifyComment("All good today")).toBeNull();
  });

  it("picks the most urgent matching category", () => {
    expect(classifyComment("Lid is broken and there's a needle inside")?.category).toBe("safety");
    expect(classifyComment("Gate was locked, couldn't reach the bin")?.category).toBe("access");
    expect(classifyComment("Lid hinge is broken")?.category).toBe("damage");
    expect(classifyComment("Rats around the dumpster")?.category).toBe("pests");
    expect(classifyComment("Old couch left next to it")?.category).toBe("bulky");
    expect(classifyComment("Could we get another bin here?")?.category).toBe("request");
  });

  it("does not match words inside other words", () => {
    expect(classifyComment("The lidar sensor was fine")).toBeNull();
  });
});

describe("draftsForPickup", () => {
  it("creates nothing for a clean pickup", () => {
    expect(draftsForPickup(pickup())).toEqual([]);
  });

  it("creates one task per problem, keyed by bin so repeats merge", () => {
    const drafts = draftsForPickup(pickup({
      serviceCompleted: false, serviceNotCompletedReason: "Truck broke down",
      maintenanceIssue: true, maintenanceNotes: "Wheel missing",
      overflow: true, fullnessPercent: 100,
      contamination: "A_LOT",
      comments: "Gate locked, had to come back later",
    }));
    expect(drafts.map(d => d.rule)).toEqual(["missed", "maintenance", "overflow", "contamination", "comment:access"]);
    expect(drafts.find(d => d.rule === "missed")).toMatchObject({ key: "missed:ALPINE:LANDFILL", priority: "HIGH", dueInDays: 0 });
    expect(drafts.find(d => d.rule === "maintenance")?.detail).toContain("Wheel missing");
    expect(drafts.find(d => d.rule === "contamination")?.priority).toBe("LOW");
  });

  it("folds a bulky-waste comment into the overflow task", () => {
    const drafts = draftsForPickup(pickup({ overflow: true, comments: "Waste piled outside the bin." }));
    expect(drafts.map(d => d.rule)).toEqual(["overflow"]);
    expect(drafts[0].detail).toContain("Waste piled outside the bin.");
    expect(draftsForPickup(pickup({ comments: "Old couch left next to it" })).map(d => d.rule)).toEqual(["comment:bulky"]);
  });

  it("uses the same key for the same bin on another day", () => {
    const a = draftsForPickup(pickup({ overflow: true }))[0];
    const b = draftsForPickup(pickup({ id: 2, overflow: true, collectionDate: new Date("2026-11-22T18:00:00Z") }))[0];
    expect(a.key).toBe(b.key);
  });
});
