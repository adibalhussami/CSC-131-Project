import { describe, expect, it } from "vitest";
import { addDays, campusTime, csvDate, dayKey, eyebrowDate, parseCsvDate, parseDay } from "@/lib/time";

describe("campusTime", () => {
  it("converts Pacific standard time (UTC-8)", () => {
    expect(campusTime(2026, 1, 15, 9, 30).toISOString()).toBe("2026-01-15T17:30:00.000Z");
  });

  it("converts Pacific daylight time (UTC-7)", () => {
    expect(campusTime(2026, 7, 4).toISOString()).toBe("2026-07-04T07:00:00.000Z");
  });

  it("handles the spring-forward day", () => {
    // 2026-03-08: 2:00 PST jumps to 3:00 PDT; midnight is still PST.
    expect(campusTime(2026, 3, 8).toISOString()).toBe("2026-03-08T08:00:00.000Z");
    expect(campusTime(2026, 3, 8, 12).toISOString()).toBe("2026-03-08T19:00:00.000Z");
  });

  it("handles the fall-back day", () => {
    // 2026-11-01: midnight is PDT, noon is PST.
    expect(campusTime(2026, 11, 1).toISOString()).toBe("2026-11-01T07:00:00.000Z");
    expect(campusTime(2026, 11, 1, 12).toISOString()).toBe("2026-11-01T20:00:00.000Z");
  });

  it("rolls over out-of-range days like Date.UTC", () => {
    expect(campusTime(2026, 1, 32).toISOString()).toBe(campusTime(2026, 2, 1).toISOString());
  });
});

describe("parseDay", () => {
  it("returns the start of the campus day", () => {
    expect(parseDay("2026-10-08")?.toISOString()).toBe("2026-10-08T07:00:00.000Z");
  });

  it.each([undefined, "", "2026-10-8", "10/08/2026", "2026-10-08T00:00", "abc"])("rejects %j", s => {
    expect(parseDay(s)).toBeNull();
  });
});

describe("parseCsvDate", () => {
  it("accepts a space or T separator", () => {
    expect(parseCsvDate("2026-10-08 14:30")?.toISOString()).toBe("2026-10-08T21:30:00.000Z");
    expect(parseCsvDate(" 2026-10-08T14:30 ")?.toISOString()).toBe("2026-10-08T21:30:00.000Z");
  });

  it("rejects dates without a time", () => {
    expect(parseCsvDate("2026-10-08")).toBeNull();
  });
});

describe("formatting", () => {
  // 2026-10-09 05:15 UTC is still Oct 8 on campus.
  const d = new Date("2026-10-09T05:15:00Z");

  it("dayKey and csvDate use campus time", () => {
    expect(dayKey(d)).toBe("2026-10-08");
    expect(csvDate(d)).toBe("2026-10-08 22:15");
  });

  it("csvDate round-trips through parseCsvDate", () => {
    const t = new Date("2026-06-01T18:45:00Z");
    expect(parseCsvDate(csvDate(t))?.getTime()).toBe(t.getTime());
  });

  it("eyebrowDate", () => {
    expect(eyebrowDate(d)).toBe("08-Oct-26");
  });
});

describe("addDays", () => {
  it("returns the start of the campus day n days later", () => {
    expect(addDays(new Date("2026-10-08T21:30:00Z"), 1).toISOString()).toBe("2026-10-09T07:00:00.000Z");
  });

  it("crosses the DST change by calendar days, not 24h blocks", () => {
    expect(addDays(parseDay("2026-10-31")!, 1).toISOString()).toBe("2026-11-01T07:00:00.000Z");
    expect(addDays(parseDay("2026-11-01")!, 1).toISOString()).toBe("2026-11-02T08:00:00.000Z");
  });
});
