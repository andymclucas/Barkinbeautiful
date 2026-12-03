import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { PriceTierPicker } from "./EditPriceTiers";
import type { PriceOption } from "@shared/groomPricing";

/** Small-medium classic: $145 casual, $120 8-weekly, $110 6-weekly. */
const OPTIONS: PriceOption[] = [
  { id: 1, name: "Full Groom (Classic) - New Client - Small-Medium", tier: "new", priceAud: "145.00", priceMode: "fixed", requiresManualPrice: false, bandSpecific: true },
  { id: 2, name: "Full Groom (Classic) - Regular Client - Small-Medium", tier: "regular", priceAud: "120.00", priceMode: "fixed", requiresManualPrice: false, bandSpecific: true },
  { id: 3, name: "Full Groom (Classic) - VIP Client - Small-Medium", tier: "vip", priceAud: "110.00", priceMode: "fixed", requiresManualPrice: false, bandSpecific: true },
];

describe("PriceTierPicker (ticket 0138)", () => {
  it("names the rates the salon's way, 6-weekly first", () => {
    render(<PriceTierPicker options={OPTIONS} price="" onPick={() => {}} />);
    const buttons = screen.getAllByRole("button");
    expect(buttons.map((b) => b.textContent)).toEqual(["6-weekly$110.00", "8-weekly +$120.00", "Casual$145.00"]);
  });

  it("fills the price with the rate tapped", () => {
    const onPick = vi.fn();
    render(<PriceTierPicker options={OPTIONS} price="0.00" onPick={onPick} />);
    fireEvent.click(screen.getByRole("button", { name: /8-weekly/ }));
    expect(onPick).toHaveBeenCalledWith("120.00");
  });

  it("marks the rate already in the box", () => {
    render(<PriceTierPicker options={OPTIONS} price="110" onPick={() => {}} />);
    expect(screen.getByRole("button", { name: /6-weekly/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /Casual/ })).toHaveAttribute("aria-pressed", "false");
  });

  it("shows a tier with no price as dead, not missing", () => {
    render(<PriceTierPicker options={OPTIONS.filter((o) => o.tier !== "regular")} price="" onPick={() => {}} />);
    expect(screen.getByRole("button", { name: /8-weekly/ })).toBeDisabled();
  });

  it("renders nothing with no options", () => {
    const { container } = render(<PriceTierPicker options={[]} price="" onPick={() => {}} />);
    expect(container).toBeEmptyDOMElement();
  });
});
