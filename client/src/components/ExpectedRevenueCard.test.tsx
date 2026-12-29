import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
vi.mock("@/lib/trpc", () => ({ trpc: {} }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
import { ExpectedRevenueView } from "./ExpectedRevenueCard";
import { expectedRevenue } from "@shared/expectedRevenue";

const base = (weeklyTarget: number | null, canSetTarget = true) => ({
  ...expectedRevenue({ bookedTotal: 12072, membershipWeekly: 4662, days: 7, weeklyTarget }),
  days: 7,
  weeklyTarget,
  bookings: 164,
  unpriced: 2,
  canSetTarget,
});

describe("ExpectedRevenueView", () => {
  it("shows the expected total, its parts and the gap to target", () => {
    render(<ExpectedRevenueView data={base(15600)} />);
    expect(screen.getByText("$16,734")).toBeInTheDocument();
    expect(screen.getByText(/\$12,072 booked across 164 appointments/)).toBeInTheDocument();
    expect(screen.getByText(/2 with no price, not counted/)).toBeInTheDocument();
    expect(screen.getByText("$15,600")).toBeInTheDocument();
    expect(screen.getByText("$1,134 over target · 107%")).toBeInTheDocument();
  });

  it("says short when under", () => {
    render(<ExpectedRevenueView data={base(20000)} />);
    expect(screen.getByText("$3,266 short · 84%")).toBeInTheDocument();
  });

  it("lets the owner set the target", () => {
    const onSave = vi.fn();
    render(<ExpectedRevenueView data={base(null)} onSaveTarget={onSave} />);
    expect(screen.getByText("No weekly target set yet")).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("Change weekly target"));
    fireEvent.change(screen.getByLabelText("Weekly target"), { target: { value: "$15,600" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSave).toHaveBeenCalledWith(15600);
  });

  it("shows no pencil to someone who cannot set it", () => {
    render(<ExpectedRevenueView data={base(null, false)} />);
    expect(screen.queryByLabelText("Change weekly target")).toBeNull();
    expect(screen.getByText("No target set")).toBeInTheDocument();
  });
});
