import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";

/* A plain function rather than vi.fn for mutateAsync: vi.fn tracks a
   rejected result by chaining its own handler, which vitest then reports
   as unhandled even though the box catches it. */
const sellCalls: unknown[] = [];
let sellResult: () => Promise<unknown> = async () => ({});
const sellAsync = (input: unknown) => {
  sellCalls.push(input);
  return sellResult();
};

vi.mock("@/lib/trpc", () => ({
  trpc: {
    useUtils: () => ({
      appointmentAddOns: { list: { invalidate: vi.fn() } },
      retail: { sellable: { invalidate: vi.fn() } },
    }),
    retail: {
      sellable: {
        useQuery: () => ({
          data: [
            { id: 7, name: "Oatmeal shampoo", priceAud: "24.95", stockQty: 10 },
          ],
        }),
      },
    },
    appointmentAddOns: {
      addRetail: {
        useMutation: () => ({
          mutate: vi.fn(),
          mutateAsync: sellAsync,
          isPending: false,
        }),
      },
    },
  },
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { AppointmentRetail } from "./AppointmentRetail";
import { PendingExtras } from "@shared/pendingExtras";

/*
 * Fix desk 0151, Lauren, 08/12/2026: a product chosen in the shop box,
 * then Save Changes pressed instead of Add, closed the panel and was
 * never added. The panel's save now adds what the box is holding.
 */
describe("a product picked but not added", () => {
  beforeEach(() => {
    sellCalls.length = 0;
  });

  const pick = (pending: PendingExtras) => {
    render(<AppointmentRetail appointmentId={42} pending={pending} />);
    fireEvent.click(screen.getByRole("button", { name: /Add a product/i }));
    fireEvent.click(screen.getByRole("button", { name: /Oatmeal shampoo/i }));
  };

  it("holds nothing until a product is chosen", () => {
    const pending = new PendingExtras();
    render(<AppointmentRetail appointmentId={42} pending={pending} />);
    expect(pending.size).toBe(0);
  });

  it("is added by the panel's save", async () => {
    sellResult = async () => ({ name: "Oatmeal shampoo", unitPrice: "24.95" });
    const pending = new PendingExtras();
    pick(pending);
    expect(pending.size).toBe(1);

    let ok = false;
    await act(async () => {
      ok = await pending.flushAll();
    });
    expect(ok).toBe(true);
    expect(sellCalls).toEqual([
      { appointmentId: 42, retailProductId: 7, quantity: 1 },
    ]);
  });

  it("keeps the panel open when the sale is refused", async () => {
    sellResult = async () => {
      throw new Error("Oatmeal shampoo is archived and not for sale");
    };
    const pending = new PendingExtras();
    pick(pending);

    let ok = true;
    await act(async () => {
      ok = await pending.flushAll();
    });
    expect(ok).toBe(false);
  });
});
