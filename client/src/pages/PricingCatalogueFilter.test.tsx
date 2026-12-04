import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/lib/trpc", () => ({ trpc: {} }));
import { CatalogueFilterBar, CutDot } from "./Pricing";

describe("CutDot", () => {
  it("is green for classic and purple for styled", () => {
    render(<><CutDot name="Full Groom (Classic) - New Client - Small" /><CutDot name="Full Groom (Styled) - VIP Client - Small" /><CutDot name="Tidy - Small" /></>);
    expect(screen.getByRole("img", { name: "Classic groom" })).toHaveClass("bg-emerald-500");
    expect(screen.getByRole("img", { name: "Styled groom" })).toHaveClass("bg-purple-500");
    expect(screen.getAllByRole("img")).toHaveLength(2);
  });
});

describe("CatalogueFilterBar", () => {
  it("changes the cut and the client tier", async () => {
    const onChange = vi.fn();
    render(<CatalogueFilterBar filter={{ cut: "all", tier: "all" }} onChange={onChange} />);
    await userEvent.click(screen.getByRole("button", { name: /Styled/ }));
    expect(onChange).toHaveBeenLastCalledWith({ cut: "styled", tier: "all" });
    await userEvent.click(screen.getByRole("button", { name: "VIP (existing)" }));
    expect(onChange).toHaveBeenLastCalledWith({ cut: "all", tier: "vip" });
  });
});
