import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

const mutate = vi.fn();
vi.mock("@/lib/trpc", () => ({
  trpc: { calendar: { setPaymentPlan: { useMutation: () => ({ isPending: false, mutate: (i: unknown) => mutate(i) }) } } },
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
// Radix Select does not open in jsdom; a plain select stands in for it.
vi.mock("@/components/ui/select", () => ({
  Select: ({ value, onValueChange, children }: { value: string; onValueChange: (v: string) => void; children: React.ReactNode }) => (
    <select aria-label="Payment" value={value} onChange={(e) => onValueChange(e.target.value)}>{children}</select>
  ),
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectContent: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  SelectItem: ({ value, children }: { value: string; children: React.ReactNode }) => <option value={value}>{children}</option>,
}));

import { PaymentPlanControl } from "./PaymentPlanControl";

describe("PaymentPlanControl (Andy, 01/12/2026)", () => {
  beforeEach(() => mutate.mockClear());

  it("shows how the booking is paid now", () => {
    render(<PaymentPlanControl appointmentId={5} payWithStoreCredit={1} inSeries={false} />);
    expect((screen.getByLabelText("Payment") as HTMLSelectElement).value).toBe("credit");
  });

  it("switches a whole repeat to store credit by default", () => {
    render(<PaymentPlanControl appointmentId={5} payWithStoreCredit={null} inSeries />);
    fireEvent.change(screen.getByLabelText("Payment"), { target: { value: "credit" } });
    expect(mutate).toHaveBeenCalledWith({ appointmentId: 5, payWithStoreCredit: true, scope: "series" });
  });

  it("can change just this visit in a repeat", () => {
    render(<PaymentPlanControl appointmentId={5} payWithStoreCredit={1} inSeries />);
    fireEvent.click(screen.getByLabelText("Also change the later visits in this repeat"));
    fireEvent.change(screen.getByLabelText("Payment"), { target: { value: "day" } });
    expect(mutate).toHaveBeenCalledWith({ appointmentId: 5, payWithStoreCredit: false, scope: "this" });
  });

  it("has no series option for a one-off booking", () => {
    render(<PaymentPlanControl appointmentId={5} payWithStoreCredit={null} inSeries={false} />);
    expect(screen.queryByLabelText("Also change the later visits in this repeat")).not.toBeInTheDocument();
  });
});
