import { describe, expect, it } from "vitest";
import { accountAccessFromStaffProfiles, ACCESS_REVOKED_MESSAGE } from "./staffAccessRules";

const check = (role: string, profileStatuses: string[], isStaffAdministrator = false) =>
  accountAccessFromStaffProfiles({ role, profileStatuses, isStaffAdministrator });

describe("accountAccessFromStaffProfiles — revoking a groomer ends their access", () => {
  it("signs out a revoked groomer, who holds the admin role", () => {
    expect(check("admin", ["revoked"])).toEqual({ allowed: false, reason: ACCESS_REVOKED_MESSAGE });
  });

  it("keeps an admin who is still approved somewhere", () => {
    expect(check("admin", ["revoked", "approved"])).toEqual({ allowed: true });
  });

  it("never refuses the salon owner, even with a revoked profile", () => {
    expect(check("admin", ["revoked"], true)).toEqual({ allowed: true });
  });

  it("leaves an owner row that predates invitations alone", () => {
    expect(check("admin", ["not_invited"])).toEqual({ allowed: true });
  });

  it("refuses an admin whose invitation has not been approved yet", () => {
    expect(check("admin", ["awaiting_approval"]).allowed).toBe(false);
    expect(check("admin", ["invited"]).allowed).toBe(false);
    expect(check("admin", ["awaiting_approval", "approved"])).toEqual({ allowed: true });
  });

  it("leaves platform accounts with no staff profile alone", () => {
    expect(check("admin", [])).toEqual({ allowed: true });
  });

  it("requires an approved profile for a restricted staff account", () => {
    expect(check("staff", ["approved"])).toEqual({ allowed: true });
    expect(check("staff", ["revoked"]).allowed).toBe(false);
    expect(check("staff", ["awaiting_approval"]).allowed).toBe(false);
    expect(check("staff", []).allowed).toBe(false);
  });
});

describe("accountRoleForApprovedProfile — approval and restore grant the same access", async () => {
  const { accountRoleForApprovedProfile } = await import("./staffAccessRules");
  it("gives a groomer admin, as Lauren asked", () => {
    expect(accountRoleForApprovedProfile("groomer")).toBe("admin");
  });
  it("keeps everyone else on the restricted staff view", () => {
    for (const role of ["bather", "receptionist", "manager", "owner", null, undefined]) {
      expect(accountRoleForApprovedProfile(role)).toBe("staff");
    }
  });
});

describe("roleToWriteOnApproval — restoring access never takes access away", async () => {
  const { roleToWriteOnApproval } = await import("./staffAccessRules");
  it("brings a restored groomer back as admin", () => {
    expect(roleToWriteOnApproval("groomer", "staff")).toBe("admin");
  });
  it("leaves a manager the owner made an admin as an admin", () => {
    expect(roleToWriteOnApproval("manager", "admin")).toBeNull();
  });
  it("changes nothing when the account already has the right role", () => {
    expect(roleToWriteOnApproval("bather", "staff")).toBeNull();
    expect(roleToWriteOnApproval("groomer", "admin")).toBeNull();
  });
  it("gives a restricted role to an account that had none", () => {
    expect(roleToWriteOnApproval("bather", "user")).toBe("staff");
  });
});
