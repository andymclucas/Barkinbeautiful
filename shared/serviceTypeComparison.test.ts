import { describe, expect, it } from "vitest";
import { compareServiceTypes } from "./serviceTypeComparison";

describe("compareServiceTypes", () => {
  it("puts each service beside the same service last period", () => {
    const rows = compareServiceTypes(
      [{ serviceType: "classic_groom", count: 78, revenue: 6980 }, { serviceType: "deshed", count: 4, revenue: 660 }],
      [{ serviceType: "classic_groom", count: 40, revenue: 3500 }],
    );
    expect(rows[0]).toMatchObject({ serviceType: "classic_groom", previousCount: 40, previousRevenue: 3500 });
    // New this period: nothing before, not "still loading".
    expect(rows[1]).toMatchObject({ serviceType: "deshed", previousCount: 0, previousRevenue: 0 });
  });

  it("keeps a service that has gone, at $0, after the current ones", () => {
    const rows = compareServiceTypes(
      [{ serviceType: "classic_groom", count: 10, revenue: 900 }],
      [{ serviceType: "bath_only", count: 2, revenue: 100 }, { serviceType: "styled_groom", count: 5, revenue: 800 }, { serviceType: "classic_groom", count: 9, revenue: 800 }],
    );
    expect(rows.map((r) => r.serviceType)).toEqual(["classic_groom", "styled_groom", "bath_only"]);
    expect(rows[1]).toMatchObject({ count: 0, revenue: 0, previousCount: 5, previousRevenue: 800 });
  });

  it("leaves the earlier figures undefined while they are loading", () => {
    const [row] = compareServiceTypes([{ serviceType: "fft", count: 4, revenue: 300 }], undefined);
    expect(row.previousRevenue).toBeUndefined();
    expect(row.previousCount).toBeUndefined();
  });
});
