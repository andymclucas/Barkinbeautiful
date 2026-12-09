import { describe, expect, it } from "vitest";
import { cardSaveErrorMessage } from "./cardSaveError";

describe("cardSaveErrorMessage", () => {
  it("says a decline was the bank's $0 check and nothing was charged", () => {
    const m = cardSaveErrorMessage({
      code: "card_declined",
      decline_code: "do_not_honor",
      message: "Your card was declined.",
    });
    expect(m).toMatch(/bank turned down the \$0 check/);
    expect(m).toMatch(/Nothing was charged/);
    expect(m).toMatch(/card link/);
  });
  it("names insufficient funds when the bank gave it", () => {
    expect(
      cardSaveErrorMessage({
        code: "card_declined",
        decline_code: "insufficient_funds",
      })
    ).toMatch(/not enough funds/);
  });
  it("points a failed bank confirmation at the link", () => {
    expect(
      cardSaveErrorMessage({ code: "setup_intent_authentication_failure" })
    ).toMatch(/own phone/);
  });
  it("keeps Stripe's own wording for a mistyped card", () => {
    expect(
      cardSaveErrorMessage({
        code: "incorrect_number",
        message: "Your card number is incorrect.",
      })
    ).toBe("Your card number is incorrect.");
  });
  it("has a fallback", () => {
    expect(cardSaveErrorMessage(undefined)).toBe(
      "That card could not be saved"
    );
    expect(cardSaveErrorMessage({})).toBe("That card could not be saved");
  });
});
