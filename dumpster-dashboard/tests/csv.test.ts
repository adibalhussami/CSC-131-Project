import type { PickupRecord } from "@prisma/client";
import { describe, expect, it } from "vitest";
import { CSV_HEADER, csvToRecords, parseCsv, recordsToCsv } from "@/lib/csv";

describe("parseCsv", () => {
  it("parses quoted fields with commas, quotes and newlines", () => {
    expect(parseCsv('a,"b,c","say ""hi""","line1\nline2"\n')).toEqual([["a", "b,c", 'say "hi"', "line1\nline2"]]);
  });

  it("handles CRLF, a BOM, a missing final newline and blank lines", () => {
    expect(parseCsv("\uFEFFx,y\r\n\r\n1,2\r\n3,")).toEqual([["x", "y"], ["1", "2"], ["3", ""]]);
  });

  it("keeps empty fields", () => {
    expect(parseCsv(",,\n")).toEqual([]); // all-blank rows are dropped
    expect(parseCsv("a,,c")).toEqual([["a", "", "c"]]);
  });
});

const record = (over: Partial<PickupRecord> = {}): PickupRecord => ({
  id: 1, collectionDate: new Date("2026-10-08T21:30:00Z"), building: "Alpine", location: "ALPINE", binId: "B-001",
  driverName: "Laura", driverId: null, wasteStream: "LANDFILL", fullnessPercent: 85, contamination: "A_LITTLE",
  overflow: true, comments: 'Lid broken, "again", call\nfacilities', containerSize: null, serviceCompleted: true,
  serviceNotCompletedReason: null, maintenanceIssue: false, maintenanceNotes: null, isDemo: false,
  ...over,
} as PickupRecord);

describe("recordsToCsv / csvToRecords", () => {
  it("writes the header row", () => {
    expect(recordsToCsv([]).trimEnd()).toBe(CSV_HEADER.map(h => `"${h}"`).join(","));
  });

  it("round-trips records", () => {
    const rs = [record(), record({ id: 2, binId: null, comments: null, overflow: false, wasteStream: "ORGANICS", contamination: "NONE" })];
    const { records, skipped } = csvToRecords(recordsToCsv(rs));
    expect(skipped).toBe(0);
    expect(records).toEqual(rs.map(r => ({
      collectionDate: r.collectionDate, building: r.building, location: r.location, binId: r.binId, driverName: r.driverName,
      wasteStream: r.wasteStream, fullnessPercent: r.fullnessPercent, contamination: r.contamination, overflow: r.overflow, comments: r.comments,
    })));
  });

  it("accepts lowercase enums and skips invalid rows", () => {
    const csv = [
      CSV_HEADER.join(","),
      "2026-10-08 09:00,Alpine,ALPINE,,Laura,recycling,40,none,false,",
      "2026-10-08 09:00,Alpine,ALPINE,,Laura,RECYCLING,101,NONE,false,", // fullness out of range
      "2026-10-08 09:00,Alpine,ALPINE,,Laura,PAPER,40,NONE,false,", // unknown stream
      "not a date,Alpine,ALPINE,,Laura,RECYCLING,40,NONE,false,",
      "2026-10-08 09:00,,ALPINE,,Laura,RECYCLING,40,NONE,false,", // no building
      "2026-10-08 09:00,Alpine", // too few columns
    ].join("\n");
    const { records, skipped } = csvToRecords(csv);
    expect(skipped).toBe(5);
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ wasteStream: "RECYCLING", contamination: "NONE", binId: null, comments: null, overflow: false });
  });

  it("truncates long comments to the column size", () => {
    const { records } = csvToRecords(recordsToCsv([record({ comments: "x".repeat(1500) })]));
    expect(records[0].comments).toHaveLength(1000);
  });
});
