import { describe, expect, it } from "vitest";
import { weekdayCapacityFromForm, weekdayCapacityToForm } from "./staffWeekdayCapacityForm";

describe("staff weekday capacity form (fix desk 0179)", () => {
  it("fills only the days that differ", () => {
    const form = weekdayCapacityToForm('{"thu":6}');
    expect(form.clipCapacity_thu).toBe("6");
    expect(form.clipCapacity_tue).toBe("");
  });

  it("saves the filled boxes, and null when all are blank", () => {
    expect(weekdayCapacityFromForm({ clipCapacity_thu: "6", clipCapacity_tue: " " })).toEqual({ thu: 6 });
    expect(weekdayCapacityFromForm({})).toBeNull();
  });

  it("clamps to 1-50 and skips nonsense", () => {
    expect(weekdayCapacityFromForm({ clipCapacity_fri: "0", clipCapacity_wed: "99", clipCapacity_mon: "x" })).toEqual({ fri: 1, wed: 50 });
  });
});
