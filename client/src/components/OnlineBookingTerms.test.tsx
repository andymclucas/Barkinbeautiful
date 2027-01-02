import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { OnlineBookingTerms, depositOutcomeText } from "./OnlineBookingTerms";

describe("OnlineBookingTerms", () => {
  it("states the $50 deposit and the 72 hours when a deposit is due", () => {
    render(<OnlineBookingTerms depositRequired />);
    expect(screen.getByRole("note", { name: "A $50 deposit is required" })).toBeInTheDocument();
    expect(screen.getByText(/comes off your total bill/)).toBeInTheDocument();
    expect(screen.getByText(/cannot be cancelled within 72 hours/)).toBeInTheDocument();
  });

  it("still states the 72 hours when no deposit is due", () => {
    render(<OnlineBookingTerms depositRequired={false} />);
    expect(screen.getByText("No deposit is needed for this booking.")).toBeInTheDocument();
    expect(screen.getByText(/cannot be cancelled within 72 hours/)).toBeInTheDocument();
  });
});

describe("depositOutcomeText", () => {
  it("says nothing when no deposit is due", () => {
    expect(depositOutcomeText({ required: false, cardOnFile: false, returned: null })).toBeNull();
  });
  it("names the saved card when there is one", () => {
    expect(depositOutcomeText({ required: true, cardOnFile: true, returned: null })).toMatch(/card you have saved/);
  });
  it("thanks them on return from Stripe, and warns when they skipped it", () => {
    expect(depositOutcomeText({ required: true, cardOnFile: false, returned: "saved" })).toMatch(/card is saved/);
    expect(depositOutcomeText({ required: true, cardOnFile: false, returned: "skipped" })).toMatch(/no card was saved/);
  });
});
