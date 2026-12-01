import { describe, expect, it } from "vitest";
import { buildVerificationEmail, SIGNUP_EMAIL_FROM_NAME } from "./signupVerification";

describe("the signup code email is Groomigo's", () => {
  it("leads with Groomigo's logo when given one, and is sent as Groomigo", () => {
    const mail = buildVerificationEmail("123456", "https://staff.example/groomigo-logo-on-light-v1.png");
    expect(mail.html).toContain('<img src="https://staff.example/groomigo-logo-on-light-v1.png" alt="Groomigo"');
    expect(mail.html).toContain("123456");
    expect(SIGNUP_EMAIL_FROM_NAME).toBe("Groomigo");
  });

  it("still sends the code without a logo", () => {
    expect(buildVerificationEmail("123456").html).not.toContain("<img");
  });
});
