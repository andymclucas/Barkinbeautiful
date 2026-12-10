import { describe, it, expect } from "vitest";
import { addOnBreakdown, addOnsTotal } from "./appointmentAddOns";

// Ticket 0159: the Workflow checkout showed "+ $65 extras" with no name.
describe("addOnBreakdown", () => {
  const addOns = [
    { name: "Teeth clean", unitPrice: "65.00", quantity: 1 },
    { name: "Nail grind", unitPrice: "10.00", quantity: 2 },
    { name: "De-matt", unitPrice: "40.00", quantity: 1, discountPercent: "25" },
    { name: "  ", unitPrice: "5.00" },
  ];

  it("names each extra with its net total and quantity", () => {
    expect(addOnBreakdown(addOns)).toEqual([
      { name: "Teeth clean", quantity: 1, total: 65 },
      { name: "Nail grind", quantity: 2, total: 20 },
      { name: "De-matt", quantity: 1, total: 30 },
      { name: "Extra", quantity: 1, total: 5 },
    ]);
  });

  it("adds up to exactly what addOnsTotal says is owed", () => {
    const sum = addOnBreakdown(addOns).reduce((cents, line) => cents + Math.round(line.total * 100), 0);
    expect((sum / 100).toFixed(2)).toBe(addOnsTotal(addOns));
  });

  it("is empty when there are no extras", () => {
    expect(addOnBreakdown([])).toEqual([]);
  });
});
