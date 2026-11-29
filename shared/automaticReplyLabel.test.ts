import { describe, expect, it } from "vitest";
import { automaticReplyLabel } from "./inboundReplyAction";

describe("automaticReplyLabel (ticket 0106)", () => {
  it("says a Y confirmed, not cancelled", () => {
    expect(automaticReplyLabel("confirm")).toBe("Confirmed automatically — client replied Y");
  });
  it("still says an N cancelled", () => {
    expect(automaticReplyLabel("cancel")).toBe("Cancelled automatically — client replied N");
  });
  it("never claims a cancellation it cannot see", () => {
    expect(automaticReplyLabel("unknown")).toBe("Handled automatically");
    expect(automaticReplyLabel(null)).toBe("Handled automatically");
  });
});
