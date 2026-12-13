import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

/**
 * The cash box on the Counter sale screen.
 *
 * Lauren, 11/12/2026: a walk-in paid $50 cash for a counter sale and the
 * screen "wouldn't let me enter the cash amount so had to use a
 * calculator for change".
 *
 * tRPC is stubbed here rather than through a shared helper: this screen
 * needs four queries and two mutations, and only the sale mutation's
 * result matters to what is being tested.
 */

const sold = vi.fn();

vi.mock("@/lib/trpc", () => {
  const query = (data: unknown) => () => ({
    data,
    isFetching: false,
    refetch: () => {},
  });
  const mutation = (result: unknown) => (opts: any) => ({
    isPending: false,
    mutate: (variables: any) => {
      sold(variables);
      opts?.onSuccess?.(result, variables);
    },
  });
  return {
    trpc: {
      clients: {
        list: {
          useQuery: query({
            clients: [{ id: 7, firstName: "Walk", lastName: "In", phone: "" }],
          }),
        },
        create: { useMutation: mutation({}) },
      },
      retail: {
        sellable: {
          useQuery: query([
            {
              id: 3,
              name: "Oatmeal shampoo",
              priceAud: "35.95",
              isActive: true,
            },
          ]),
        },
      },
      counterSale: {
        forDay: { useQuery: query({ sales: [], takings: 0 }) },
        sell: {
          useMutation: mutation({
            invoiceNumber: "INV-1",
            total: "35.95",
            paid: true,
            description: "",
            warnings: [],
          }),
        },
        voidSale: { useMutation: mutation({}) },
      },
    },
  };
});

// The real picker is a searchable popover; a plain select is enough to
// put a product on the sale.
vi.mock("@/components/RetailProductPicker", () => ({
  RetailProductPicker: ({ products, value, onChange }: any) => (
    <select
      aria-label="Product"
      value={value}
      onChange={e => onChange(e.target.value)}
    >
      <option value="">Pick</option>
      {products.map((p: any) => (
        <option key={p.id} value={String(p.id)}>
          {p.name}
        </option>
      ))}
    </select>
  ),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}));

import { CounterSale } from "./CounterSale";

async function ringUpShampoo() {
  render(<CounterSale />);
  fireEvent.change(
    screen.getByPlaceholderText("Search name, phone or email…"),
    {
      target: { value: "walk" },
    }
  );
  fireEvent.click(await screen.findByText("Walk In"));
  fireEvent.change(screen.getByLabelText("Product"), {
    target: { value: "3" },
  });
  fireEvent.click(screen.getByRole("button", { name: /Add/ }));
}

describe("CounterSale cash box", () => {
  beforeEach(() => sold.mockClear());

  it("shows the change for $50 cash against a $35.95 sale", async () => {
    await ringUpShampoo();
    fireEvent.change(screen.getByLabelText("Cash handed over"), {
      target: { value: "50" },
    });
    expect(screen.getByTestId("cash-change").textContent).toBe("Change $14.05");
  });

  it("says how short a tender below the total is", async () => {
    await ringUpShampoo();
    fireEvent.change(screen.getByLabelText("Cash handed over"), {
      target: { value: "20" },
    });
    expect(screen.getByText("$15.95 short")).toBeInTheDocument();
  });

  it("keeps the change on screen after the sale, until Done", async () => {
    await ringUpShampoo();
    fireEvent.change(screen.getByLabelText("Cash handed over"), {
      target: { value: "50" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Cash" }));

    // The figure typed is never sent: the sale is recorded at its total.
    expect(sold).toHaveBeenCalledTimes(1);
    expect(sold.mock.calls[0][0]).not.toHaveProperty("cashGiven");
    expect(sold.mock.calls[0][0].paymentMethod).toBe("cash");

    const banner = screen.getByTestId("hand-back");
    expect(banner.textContent).toContain("Hand back $14.05");
    expect(banner.textContent).toContain("$50.00 cash for a $35.95 bill");

    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.queryByTestId("hand-back")).toBeNull();
  });

  it("shows no hand-back when the sale was not cash", async () => {
    await ringUpShampoo();
    fireEvent.change(screen.getByLabelText("Cash handed over"), {
      target: { value: "50" },
    });
    fireEvent.click(screen.getByRole("button", { name: "EFTPOS" }));
    expect(screen.queryByTestId("hand-back")).toBeNull();
  });
});
