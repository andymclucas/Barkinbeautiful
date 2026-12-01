import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const g = globalThis as any;
const startThread = vi.fn();
vi.mock("@/lib/trpc", () => ({
  trpc: {
    search: { everything: { useQuery: (input: { query: string }, opts: { enabled: boolean }) => ({ data: opts.enabled && input.query ? g.__results : undefined, isLoading: false }) } },
    portalChat: {
      portalStatusFor: { useQuery: (input: { clientId: number }, opts: { enabled: boolean }) => ({ data: opts.enabled ? { clientId: input.clientId, name: g.__name, portalActive: g.__active, threadId: null } : undefined }) },
      startThread: { useMutation: () => ({ isPending: false, mutate: (i: unknown) => startThread(i) }) },
    },
  },
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { NewPortalMessageDialog } from "./NewPortalMessageDialog";

describe("NewPortalMessageDialog (ticket 0118)", () => {
  beforeEach(() => {
    startThread.mockClear();
    g.__results = [{ kind: "client", id: 681, title: "Melanie Neumann", subtitle: "0400 000 000" }];
    g.__name = "Melanie Neumann";
    g.__active = true;
  });

  it("finds a client, then sends a portal message to them", async () => {
    render(<NewPortalMessageDialog open onOpenChange={() => {}} />);
    const u = userEvent.setup({ delay: null });
    await u.type(screen.getByLabelText("Client"), "Mel");
    await u.click(screen.getByRole("button", { name: /Melanie Neumann/ }));
    await u.type(screen.getByLabelText("Message"), "Hi, your next spots are open in the portal.");
    await u.click(screen.getByRole("button", { name: /Send/ }));
    expect(startThread).toHaveBeenCalledWith({ clientId: 681, body: "Hi, your next spots are open in the portal." });
  });

  it("goes straight to the message from a client's card", async () => {
    render(<NewPortalMessageDialog open onOpenChange={() => {}} clientId={681} />);
    expect(screen.queryByLabelText("Client")).not.toBeInTheDocument();
    expect(screen.getByText("Melanie Neumann")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Change" })).not.toBeInTheDocument();
  });

  it("warns when the client has not set up their portal", () => {
    g.__active = false;
    render(<NewPortalMessageDialog open onOpenChange={() => {}} clientId={681} />);
    expect(screen.getByTestId("pm-no-portal")).toHaveTextContent("won't see it until they do");
  });

  it("will not send an empty message", () => {
    render(<NewPortalMessageDialog open onOpenChange={() => {}} clientId={681} />);
    expect(screen.getByRole("button", { name: /Send/ })).toBeDisabled();
  });
});
