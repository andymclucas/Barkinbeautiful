import { describe, expect, it } from "vitest";
import {
  DEFAULT_TOAST_MS,
  HOVER_GRACE_MS,
  toastHardLimitMs,
} from "./toastLifetime";

describe("toastHardLimitMs", () => {
  it("gives a plain notice its default time plus the grace", () => {
    expect(toastHardLimitMs({})).toBe(DEFAULT_TOAST_MS + HOVER_GRACE_MS);
    expect(toastHardLimitMs({ type: "success" })).toBe(8000);
  });

  it("treats a zero duration as the default, as sonner does", () => {
    expect(toastHardLimitMs({ duration: 0 })).toBe(8000);
  });

  it("keeps a longer notice's own duration and adds the grace", () => {
    // The incoming-message popup asks for 15 seconds.
    expect(toastHardLimitMs({ duration: 15000 })).toBe(19000);
  });

  it("never removes a loading notice or one shown forever", () => {
    expect(toastHardLimitMs({ type: "loading" })).toBeNull();
    expect(toastHardLimitMs({ duration: Infinity })).toBeNull();
  });
});
