import { describe, expect, it } from "vitest";
import { isPublicStaffPhoto, staffPhotoUrl, staffPhotoUrlVariants } from "./staffPhotoAccess";

describe("staff photo access (ticket 0107)", () => {
  it("builds the same URL the upload route returns", () => {
    expect(staffPhotoUrl("staff-photos/1790801866961-cx10vp1h.jpg")).toBe("/api/staff-photo?key=staff-photos%2F1790801866961-cx10vp1h.jpg");
  });

  it("matches an encoded or unencoded stored URL", () => {
    expect(staffPhotoUrlVariants("staff-photos/a.jpg")).toEqual(["/api/staff-photo?key=staff-photos%2Fa.jpg", "/api/staff-photo?key=staff-photos/a.jpg"]);
  });

  it("is public only for an active groomer bookable online", () => {
    expect(isPublicStaffPhoto({ isActive: true, onlineBookable: true })).toBe(true);
    expect(isPublicStaffPhoto({ isActive: true, onlineBookable: false })).toBe(false);
    expect(isPublicStaffPhoto({ isActive: false, onlineBookable: true })).toBe(false);
    expect(isPublicStaffPhoto(undefined)).toBe(false);
  });
});
