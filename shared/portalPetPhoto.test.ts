import { describe, expect, it } from "vitest";
import { portalMayShowPetPhoto } from "./portalPetPhoto";

const me = { clientId: 7, tenantId: 1 };

describe("portalMayShowPetPhoto (ticket 0120)", () => {
  it("shows a client their own dog", () => {
    expect(portalMayShowPetPhoto({ clientId: 7, tenantId: 1, status: "active" }, me)).toBe(true);
  });
  it("never shows another client's dog, or one in another salon", () => {
    expect(portalMayShowPetPhoto({ clientId: 8, tenantId: 1, status: "active" }, me)).toBe(false);
    expect(portalMayShowPetPhoto({ clientId: 7, tenantId: 2, status: "active" }, me)).toBe(false);
  });
  it("hides an archived dog and a dog that does not exist", () => {
    expect(portalMayShowPetPhoto({ clientId: 7, tenantId: 1, status: "archived" }, me)).toBe(false);
    expect(portalMayShowPetPhoto(null, me)).toBe(false);
  });
});
