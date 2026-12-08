import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { PrepaidCreditBadge, PrepaidCreditBanner } from "./PrepaidCreditBanner";
import { prepaidCreditPosition } from "@shared/prepaidMembership";

const plan = { paymentGateway: "cash", status: "active", pricePerCycle: "25.00", appointmentIntervalWeeks: 6, tier: "silver" };
const at = (balance: string, plans = [plan]) => prepaidCreditPosition({ balance, memberships: plans });

describe("the prepaid credit flag on the client's page (Andy, 04/12/2026)", () => {
  it("shows nothing while there is a groom's worth or more", () => {
    const { container } = render(<PrepaidCreditBanner position={at("150.00")} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows nothing for a client who is not prepaid", () => {
    const { container } = render(<PrepaidCreditBanner position={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("says how much is left when it drops under one groom cycle", () => {
    render(<PrepaidCreditBanner position={at("200.00", [plan, plan])} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Prepaid credit running low: $200.00 left — enough for about 1 groom");
    expect(screen.getByRole("alert")).toHaveTextContent("Contact the client");
  });

  it("says it is used up at zero", () => {
    render(<PrepaidCreditBanner position={at("0")} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Prepaid credit used up");
  });

  it("has a short form for a booking", () => {
    render(<PrepaidCreditBadge position={at("40.00")} />);
    expect(screen.getByText("Prepaid low: $40.00 left")).toBeInTheDocument();
  });
});
