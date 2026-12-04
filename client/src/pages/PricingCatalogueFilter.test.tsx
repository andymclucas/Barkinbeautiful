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

  it("labels both filters, counts what is shown, and Show all clears both", async () => {
    const onChange = vi.fn();
    render(<CatalogueFilterBar filter={{ cut: "all", tier: "vip" }} onChange={onChange} shown={9} total={47} />);
    expect(screen.getByRole("group", { name: "Cut" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Client" })).toBeInTheDocument();
    expect(screen.getByTestId("catalogue-count")).toHaveTextContent("Showing 9 of 47");
    await userEvent.click(screen.getByRole("button", { name: "Show all" }));
    expect(onChange).toHaveBeenLastCalledWith({ cut: "all", tier: "all" });
  });

  it("offers no Show all when nothing is filtered", () => {
    render(<CatalogueFilterBar filter={{ cut: "all", tier: "all" }} onChange={() => {}} shown={47} total={47} />);
    expect(screen.queryByRole("button", { name: "Show all" })).toBeNull();
    expect(screen.getByTestId("catalogue-count")).toHaveTextContent("47 services");
  });
});
