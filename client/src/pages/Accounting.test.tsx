import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const g = globalThis as any;
const startConnect = vi.fn();
const choose = vi.fn();
const disconnect = vi.fn();

vi.mock("@/lib/trpc", () => ({
  trpc: {
    useUtils: () => ({ xero: { status: { invalidate: vi.fn() } } }),
    xero: {
      status: { useQuery: () => g.__xeroStatus },
      startConnect: { useMutation: () => ({ isPending: false, mutate: () => startConnect() }) },
      chooseOrganisation: { useMutation: () => ({ isPending: false, mutate: (i: unknown) => choose(i) }) },
      checkConnection: { useMutation: () => ({ isPending: false, mutate: vi.fn() }) },
      disconnect: { useMutation: () => ({ isPending: false, mutate: () => disconnect() }) },
    },
  },
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { XeroCard } from "./Accounting";

const ok = (data: unknown) => ({ isLoading: false, error: null, data });

beforeEach(() => {
  startConnect.mockReset(); choose.mockReset(); disconnect.mockReset();
  window.history.replaceState(null, "", "/accounting");
});

describe("Accounting: the salon's Xero", () => {
  it("offers Connect Xero when Groomigo's Xero app is set up and nothing is linked", async () => {
    g.__xeroStatus = ok({ configured: true, connection: null });
    render(<XeroCard />);
    expect(screen.getByText("Not connected")).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: /Connect Xero/ }));
    expect(startConnect).toHaveBeenCalledOnce();
  });

  it("says Xero isn't set up yet, with no button, before the app keys exist", () => {
    g.__xeroStatus = ok({ configured: false, connection: null });
    render(<XeroCard />);
    expect(screen.getByTestId("xero-not-set-up")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Connect Xero/ })).not.toBeInTheDocument();
  });

  it("asks which organisation when the sign-in authorised several", async () => {
    g.__xeroStatus = ok({ configured: true, connection: { orgName: null, choosing: true, orgs: [{ tenantId: "t1", name: "Salon books" }, { tenantId: "t2", name: "Other" }], connectedAt: new Date(), connectedBy: "Greg" } });
    render(<XeroCard />);
    await userEvent.setup().click(screen.getByRole("button", { name: "Salon books" }));
    expect(choose).toHaveBeenCalledWith({ xeroTenantId: "t1" });
  });

  it("shows the linked organisation and asks before disconnecting", async () => {
    g.__xeroStatus = ok({ configured: true, connection: { orgName: "Salon books", choosing: false, orgs: [], connectedAt: new Date("2026-12-14T05:00:00Z"), connectedBy: "Greg" } });
    render(<XeroCard />);
    expect(screen.getByTestId("xero-connected")).toHaveTextContent("Salon books, connected by Greg on 14 Dec 2026");
    const u = userEvent.setup();
    await u.click(screen.getByRole("button", { name: /^Disconnect$/ }));
    expect(disconnect).not.toHaveBeenCalled();
    await u.click(screen.getByRole("button", { name: /Yes, disconnect Xero/ }));
    expect(disconnect).toHaveBeenCalledOnce();
  });

  it("shows the outcome Xero's round trip came back with", () => {
    window.history.replaceState(null, "", "/accounting?xero=denied");
    g.__xeroStatus = ok({ configured: true, connection: null });
    render(<XeroCard />);
    expect(screen.getByTestId("xero-returned")).toHaveTextContent("access was not approved in Xero");
  });

  it("tells someone without the grant who can manage it", () => {
    g.__xeroStatus = { isLoading: false, error: { message: "Only the salon owner, or someone given Accounting & Xero, can manage this salon's Xero." }, data: undefined };
    render(<XeroCard />);
    expect(screen.getByTestId("xero-not-allowed")).toHaveTextContent("Accounting & Xero");
  });
});
