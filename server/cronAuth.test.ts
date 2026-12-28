import { describe, expect, it } from "vitest";
import { hasCronSecret } from "./cronAuth";

describe("hasCronSecret", () => {
  it("accepts the right bearer token", () => {
    expect(hasCronSecret("Bearer s3cret", "s3cret")).toBe(true);
  });
  it("refuses a wrong or missing one", () => {
    expect(hasCronSecret("Bearer nope", "s3cret")).toBe(false);
    expect(hasCronSecret("s3cret", "s3cret")).toBe(false);
    expect(hasCronSecret(undefined, "s3cret")).toBe(false);
  });
  it("fails closed when CRON_SECRET is unset", () => {
    expect(hasCronSecret("Bearer ", "")).toBe(false);
    expect(hasCronSecret("Bearer undefined", undefined)).toBe(false);
  });
});
