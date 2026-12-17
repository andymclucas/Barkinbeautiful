import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/lib/trpc", () => ({ trpc: {} }));

import { FuturePriceCarryPrompt } from "./SplitPaymentPanel";

describe("FuturePriceCarryPrompt (fix desk 0181)", () => {
  it("offers the price for the dog's future bookings", () => {
    const onYes = vi.fn();
    const onNo = vi.fn();
    render(<FuturePriceCarryPrompt petName="Rex" price={110} count={3} busy={false} onYes={onYes} onNo={onNo} />);
    expect(screen.getByText(/Rex has 3 future bookings/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Use $110.00 from now on" }));
    expect(onYes).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Just this visit" }));
    expect(onNo).toHaveBeenCalledOnce();
  });

  it("says it for one booking", () => {
    render(<FuturePriceCarryPrompt petName="Rex" price={110} count={1} busy={false} onYes={() => {}} onNo={() => {}} />);
    expect(screen.getByText(/1 future booking for this service/)).toBeInTheDocument();
  });
});
