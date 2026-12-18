import { describe, expect, it } from "vitest";
import { groupPortalAddOns, portalAddOnsLabel } from "./portalAddOns";

describe("portal booking extras (fix desk 0185)", () => {
  it("puts each extra on its own booking", () => {
    const grouped = groupPortalAddOns([
      { appointmentId: 1, name: "Teeth Ultra Clean + Anal Gland Pack", quantity: 1 },
      { appointmentId: 2, name: "Nail Polish", quantity: 2 },
      { appointmentId: 1, name: "Blueberry Facial", quantity: null },
    ]);
    expect(grouped.get(1)).toEqual([
      { name: "Teeth Ultra Clean + Anal Gland Pack", quantity: 1 },
      { name: "Blueberry Facial", quantity: 1 },
    ]);
    expect(portalAddOnsLabel(grouped.get(2))).toBe("Nail Polish ×2");
  });

  it("says nothing for a booking with no extras", () => {
    expect(portalAddOnsLabel(groupPortalAddOns([]).get(9))).toBe("");
    expect(portalAddOnsLabel(groupPortalAddOns([{ appointmentId: 3, name: "  ", quantity: 1 }]).get(3))).toBe("");
  });
});
