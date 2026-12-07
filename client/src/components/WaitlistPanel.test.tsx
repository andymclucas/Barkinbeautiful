import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

const joinNewMutate = vi.fn();

vi.mock("@/lib/trpc", () => ({
  trpc: {
    useUtils: () => ({ waitlist: { listEntries: { invalidate: vi.fn() } } }),
    staff: { listOperational: { useQuery: () => ({ data: [{ id: 1, name: "Megan Graham" }] }) } },
    pets: { listByClient: { useQuery: () => ({ data: [] }) } },
    memberships: { searchClients: { useQuery: () => ({ data: [] }) } },
    waitlist: {
      join: { useMutation: () => ({ mutate: vi.fn(), isPending: false }) },
      joinNewClient: { useMutation: () => ({ mutate: joinNewMutate, isPending: false }) },
    },
  },
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { AddToWaitlist } from "./WaitlistPanel";

/*
 * Lauren, 08/12/2026: "can we add new clients on this waitlist" (ticket
 * 0148). Before this the panel only searched clients already on file.
 */
describe("adding a new client to the waitlist", () => {
  beforeEach(() => joinNewMutate.mockClear());

  const openNew = (typed = "") => {
    render(<AddToWaitlist onAdded={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: /Add someone to the waitlist/i }));
    if (typed) fireEvent.change(screen.getByPlaceholderText(/Search a client or dog/i), { target: { value: typed } });
    fireEvent.click(screen.getByRole("button", { name: /New client, not on file yet/i }));
  };

  it("offers a new client from the search, starting with the name typed", () => {
    openNew("Sam Rivera");
    expect(screen.getByLabelText("First name")).toHaveValue("Sam");
    expect(screen.getByLabelText("Last name")).toHaveValue("Rivera");
  });

  it("will not add until there is a mobile and a dog", () => {
    openNew("Sam Rivera");
    const add = screen.getByRole("button", { name: /^Add to waitlist$/ });
    expect(add).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Mobile"), { target: { value: "0400000000" } });
    expect(add).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Dog's name"), { target: { value: "Biscuit" } });
    expect(add).toBeEnabled();
    fireEvent.click(add);
    expect(joinNewMutate).toHaveBeenCalledWith(expect.objectContaining({
      firstName: "Sam", lastName: "Rivera", phone: "0400000000", petName: "Biscuit",
    }));
  });
});
