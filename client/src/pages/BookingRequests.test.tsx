import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const g = globalThis as any;
vi.mock("@/lib/trpc", () => ({
  trpc: {
    useUtils: () => ({ bookingRequests: { list: { invalidate: vi.fn() }, history: { invalidate: vi.fn() } }, sidebarCounts: { get: { invalidate: vi.fn() } } }),
    bookingRequests: {
      list: { useQuery: () => ({ data: g.__waiting ?? [], isLoading: false }) },
      sourceSummary: { useQuery: () => ({ data: [] }) },
      history: { useQuery: (_: unknown, opts: { enabled: boolean }) => ({ data: opts.enabled ? g.__history : undefined, isLoading: false }) },
      approve: { useMutation: () => ({ isPending: false, mutate: vi.fn() }) },
      decline: { useMutation: () => ({ isPending: false, mutate: g.__decline }) },
    },
  },
}));
vi.mock("@/components/DashboardLayout", () => ({ default: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("wouter", () => ({ Link: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));
vi.mock("@/lib/timezone", () => ({ getActiveTimeZone: () => "Australia/Brisbane" }));

import BookingRequests from "./BookingRequests";

const row = (id: number, petName: string, outcome: string) => ({
  id, sessionId: null, scheduledStart: "2026-12-05T00:00:00Z", serviceType: "classic_groom", price: "120.00",
  status: "confirmed", workflowState: "scheduled", bookingSource: "Salon website", bookingCampaign: null,
  createdAt: "2026-11-30T00:00:00Z", clientId: 1, clientFirstName: "Andy", clientLastName: "McLucas",
  petName, petBreed: "Mastiff X", staffName: "Ash", outcome, calendarHref: `/calendar?appointment=${id}`,
});

describe("Booking requests history (01/12/2026)", () => {
  beforeEach(() => {
    g.__history = [row(1, "Link", "approved"), row(2, "Bella", "cancelled"), row(3, "Milo", "not_approved")];
  });

  it("lists every online booking with what became of it", async () => {
    render(<BookingRequests />);
    await userEvent.setup({ delay: null }).click(screen.getByRole("tab", { name: "History" }));
    const list = screen.getByTestId("booking-history");
    expect(within(list).getAllByRole("listitem")).toHaveLength(3);
    expect(within(list).getByText("Never approved")).toBeInTheDocument();
    expect(within(list).getByText("Cancelled")).toBeInTheDocument();
  });

  it("filters to one outcome", async () => {
    render(<BookingRequests />);
    const u = userEvent.setup({ delay: null });
    await u.click(screen.getByRole("tab", { name: "History" }));
    await u.click(within(screen.getByTestId("history-filters")).getByRole("button", { name: "Never approved 1" }));
    const items = within(screen.getByTestId("booking-history")).getAllByRole("listitem");
    expect(items).toHaveLength(1);
    expect(items[0]).toHaveTextContent("Milo");
  });
});

describe("Declining a request (ticket 0166)", () => {
  beforeEach(() => {
    g.__history = [];
    g.__decline = vi.fn();
    g.__waiting = [
      { ...row(7, "Rex", "waiting"), sessionId: "s1", status: "pending", scheduledStart: "2026-12-22T03:00:00Z", clientFirstName: "Sam" },
      { ...row(8, "Bo", "waiting"), sessionId: "s1", status: "pending", scheduledStart: "2026-12-22T03:00:00Z", clientFirstName: "Sam" },
    ];
  });

  it("offers a text naming the family's dogs and the day, and sends what is in the box", async () => {
    render(<BookingRequests />);
    const u = userEvent.setup({ delay: null });
    await u.click(screen.getAllByRole("button", { name: /Decline/ })[0]);
    const box = screen.getByRole("textbox", { name: "Text to the client" }) as HTMLTextAreaElement;
    expect(box.value).toContain("Hi Sam, at this time, we are currently not able to confirm your booking.");
    await u.click(screen.getByRole("button", { name: "Decline and send text" }));
    expect(g.__decline).toHaveBeenCalledWith({ appointmentId: 7, text: box.value });
  });

  it("declines with no text when the box is cleared", async () => {
    render(<BookingRequests />);
    const u = userEvent.setup({ delay: null });
    await u.click(screen.getAllByRole("button", { name: /Decline/ })[0]);
    await u.clear(screen.getByRole("textbox", { name: "Text to the client" }));
    await u.click(screen.getByRole("button", { name: "Decline, no text" }));
    expect(g.__decline).toHaveBeenCalledWith({ appointmentId: 7, text: "" });
  });
});
