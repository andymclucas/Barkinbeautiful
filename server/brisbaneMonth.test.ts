import { describe, expect, it } from "vitest";
import { brisbaneMonthRange } from "../shared/brisbaneMonth";

describe("brisbaneMonthRange (fix desk 0178)", () => {
  it("covers the whole month, Brisbane midnight to Brisbane midnight", () => {
    const r = brisbaneMonthRange("2026-12");
    expect(r.from.toISOString()).toBe("2026-11-30T14:00:00.000Z");
    expect(r.to.toISOString()).toBe("2026-12-31T14:00:00.000Z");
    expect(r.dayKeys).toHaveLength(31);
    expect(r.dayKeys[0]).toBe("2026-12-01");
    expect(r.dayKeys[30]).toBe("2026-12-31");
  });

  it("is not just the first ten hours of the 1st, which gave one dot a month", () => {
    const r = brisbaneMonthRange("2027-01");
    expect(r.to.getTime() - r.from.getTime()).toBe(31 * 86_400_000);
  });

  it("rolls over the year and knows February", () => {
    expect(brisbaneMonthRange("2027-02").dayKeys).toHaveLength(28);
    expect(brisbaneMonthRange("2028-02").dayKeys).toHaveLength(29);
    expect(brisbaneMonthRange("2026-12").to.toISOString()).toBe("2026-12-31T14:00:00.000Z");
  });

  it("refuses something that is not a month", () => {
    expect(() => brisbaneMonthRange("2026-12-01")).toThrow();
  });
});
