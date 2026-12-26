import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const pay = vi.fn();
vi.mock("@/lib/trpc", () => ({
  trpc: { clientPortal: { payTowardUpcoming: { useMutation: () => ({ isPending: false, mutate: (i: unknown) => pay(i) }) } } },
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

import { PayTowardUpcomingCard } from "./PayTowardUpcomingCard";

// Fix desk 0193: a client paying a little each fortnight toward grooms
// booked ahead, onto store credit.
describe("PayTowardUpcomingCard", () => {
  beforeEach(() => pay.mockReset());

  it("is not offered with no groom booked, or on a staff preview", () => {
    const { container, rerender } = render(<PayTowardUpcomingCard hasUpcoming={false} creditBalance={0} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<PayTowardUpcomingCard hasUpcoming readOnly creditBalance={0} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("pays the amount typed, in cents", async () => {
    render(<PayTowardUpcomingCard token="t" hasUpcoming creditBalance={0} />);
    await userEvent.type(screen.getByLabelText("Amount"), "75.50");
    await userEvent.click(screen.getByRole("button", { name: /Pay \$75\.50/ }));
    expect(pay).toHaveBeenCalledWith({ token: "t", amountCents: 7550 });
  });

  it("will not pay under $10 and says why", async () => {
    render(<PayTowardUpcomingCard hasUpcoming creditBalance={0} />);
    await userEvent.type(screen.getByLabelText("Amount"), "5");
    expect(screen.getByText("Please pay at least $10.00.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Pay/ })).toBeDisabled();
  });

  it("shows credit already on the account", () => {
    render(<PayTowardUpcomingCard hasUpcoming creditBalance={120} />);
    expect(screen.getByText(/You have \$120\.00 on your account already/)).toBeInTheDocument();
  });
});
