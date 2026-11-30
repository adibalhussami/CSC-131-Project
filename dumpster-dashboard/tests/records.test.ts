import { describe, expect, it } from "vitest";
import { filterQuery, parseFilter, statusOf } from "@/lib/records";

describe("statusOf", () => {
  it.each([
    [0, "GREEN"], [49, "GREEN"], [50, "YELLOW"], [79, "YELLOW"], [80, "RED"], [100, "RED"],
  ] as const)("%i%% -> %s", (pct, status) => {
    expect(statusOf(pct)).toBe(status);
  });
});

describe("parseFilter", () => {
  it("keeps valid values and trims them", () => {
    expect(parseFilter({ building: "  Alpine ", driverName: "Laura", wasteStream: "RECYCLING", from: "2026-10-01", to: "2026-10-31" }))
      .toEqual({ building: "Alpine", driverName: "Laura", wasteStream: "RECYCLING", from: "2026-10-01", to: "2026-10-31" });
  });

  it("drops blanks, unknown streams and malformed dates", () => {
    expect(parseFilter({ building: "  ", wasteStream: "COMPOST", from: "10/01/2026", to: "2026-13" })).toEqual({
      building: undefined, driverName: undefined, wasteStream: undefined, from: undefined, to: undefined,
    });
  });

  it("is case-sensitive for waste streams", () => {
    expect(parseFilter({ wasteStream: "landfill" }).wasteStream).toBeUndefined();
  });

  it("uses the first value of repeated params", () => {
    expect(parseFilter({ building: ["A", "B"] }).building).toBe("A");
  });

  it("round-trips through filterQuery", () => {
    const f = parseFilter({ building: "Kadema/Lassen & Co", wasteStream: "ORGANICS", from: "2026-01-01" });
    const back = parseFilter(Object.fromEntries(new URLSearchParams(filterQuery(f))));
    expect(back).toEqual(f);
    expect(filterQuery(parseFilter({}))).toBe("");
  });
});
