import { createContext, useContext, type ReactNode } from "react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const closeSalonMutate = vi.fn();
const createMutate = vi.fn();
const closurePlanFetch = vi.fn();
const inv = () => ({ invalidate: vi.fn() });

vi.mock("@/lib/trpc", () => ({
  trpc: {
    useUtils: () => ({
      staff: { listBlockouts: inv(), publicHolidays: inv(), closurePlan: { fetch: closurePlanFetch } },
      calendar: { getAppointments: inv() },
    }),
    staff: {
      createBlockout: { useMutation: () => ({ mutate: createMutate, isPending: false }) },
      updateBlockout: { useMutation: () => ({ mutate: vi.fn(), isPending: false }) },
      deleteBlockout: { useMutation: () => ({ mutate: vi.fn(), isPending: false }) },
      closeSalon: { useMutation: () => ({ mutate: closeSalonMutate, isPending: false }) },
    },
  },
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/components/StaffAvatar", () => ({ default: () => null }));
vi.mock("@/components/DateField", () => ({
  DateField: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <input type="date" value={value} onChange={e => onChange(e.target.value)} />
  ),
}));
// Radix Select needs pointer APIs jsdom lacks; a plain stand-in that
// still calls onValueChange with each item's value.
vi.mock("@/components/ui/select", () => {
  const Ctx = createContext<(v: string) => void>(() => {});
  return {
    Select: ({ onValueChange, children }: { onValueChange: (v: string) => void; children: ReactNode }) =>
      <Ctx.Provider value={onValueChange}>{children}</Ctx.Provider>,
    SelectTrigger: () => null,
    SelectValue: () => null,
    SelectContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
    SelectItem: ({ value, children }: { value: string; children: ReactNode }) => {
      const pick = useContext(Ctx);
      return <button type="button" onClick={() => pick(value)}>{children}</button>;
    },
  };
});

import { BlockoutDialog } from "./BlockoutDialog";

const staff = [{ id: 7, name: "Ash Knight" }];
const base = { open: true, onOpenChange: vi.fn(), staff, defaultStartDate: "2026-12-24" };

describe("BlockoutDialog: Close the salon (Andy, 21/12/2026)", () => {
  beforeEach(() => { closeSalonMutate.mockReset(); createMutate.mockReset(); closurePlanFetch.mockReset(); });

  it("is not offered unless allowed", () => {
    render(<BlockoutDialog {...base} />);
    expect(screen.queryByText(/Close the salon \(everyone\)/)).toBeNull();
  });

  it("closes the whole salon when no dogs are booked", async () => {
    closurePlanFetch.mockResolvedValue({ bookings: [], target: null, alreadyOnTarget: 0 });
    render(<BlockoutDialog {...base} allowCloseSalon />);
    fireEvent.click(screen.getByText(/Close the salon \(everyone\)/));
    fireEvent.click(screen.getByRole("button", { name: "Close the salon" }));
    await waitFor(() => expect(closeSalonMutate).toHaveBeenCalledWith({ startDate: "2026-12-24", endDate: "2026-12-24", reason: "Salon closed" }));
    expect(closurePlanFetch).toHaveBeenCalledWith({ startDate: "2026-12-24", endDate: "2026-12-24" });
    expect(createMutate).not.toHaveBeenCalled();
  });

  it("shows booked dogs first and closes only once staff choose to move them", async () => {
    closurePlanFetch.mockResolvedValue({
      bookings: [{ id: 1, petName: "Rex", clientName: "Sam", startLocal: "2026-12-24T09:00", staffName: "Ash Knight", workflowState: "scheduled" }],
      target: "2026-12-29", alreadyOnTarget: 0,
    });
    render(<BlockoutDialog {...base} allowCloseSalon />);
    fireEvent.click(screen.getByText(/Close the salon \(everyone\)/));
    fireEvent.click(screen.getByRole("button", { name: "Close the salon" }));
    await screen.findByTestId("closure-move-plan");
    expect(closeSalonMutate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Move it and close" }));
    expect(closeSalonMutate).toHaveBeenCalledWith({
      startDate: "2026-12-24", endDate: "2026-12-24", reason: "Salon closed", moveBookedTo: "2026-12-29",
    });
  });

  it("still blocks out a single groomer as before", () => {
    render(<BlockoutDialog {...base} allowCloseSalon />);
    fireEvent.click(screen.getByText("Ash Knight"));
    fireEvent.click(screen.getByRole("button", { name: "Block out" }));
    expect(createMutate).toHaveBeenCalledWith(expect.objectContaining({ staffId: 7, startDate: "2026-12-24", endDate: "2026-12-24", isFullDay: true }));
    expect(closeSalonMutate).not.toHaveBeenCalled();
  });
});
