import { describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";

const invalidate = vi.fn();
let onSuccess: ((result: { percent: number | null; updated: number[] }) => void) | undefined;

vi.mock("@/lib/trpc", () => ({
  trpc: {
    useUtils: () => ({ payments: { forBooking: { invalidate } } }),
    calendar: {
      setAppointmentDiscount: {
        useMutation: (opts: { onSuccess: typeof onSuccess }) => {
          onSuccess = opts.onSuccess;
          return { mutate: vi.fn(), isPending: false };
        },
      },
    },
  },
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { ApplyDiscountDialog } from "./ApplyDiscountDialog";

describe("ApplyDiscountDialog (fix desk 0182)", () => {
  it("refreshes the booking total once a discount is saved", () => {
    const onApplied = vi.fn();
    render(<ApplyDiscountDialog appointmentId={1} grossPrice="176.00" onApplied={onApplied} />);
    onSuccess?.({ percent: 15, updated: [1] });
    expect(invalidate).toHaveBeenCalledOnce();
    expect(onApplied).toHaveBeenCalledOnce();
  });
});
