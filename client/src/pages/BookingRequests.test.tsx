import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const g = globalThis as any;
vi.mock("@/lib/trpc", () => ({
  trpc: {
    useUtils: () => ({ bookingRequests: { list: { invalidate: vi.fn() }, history: { invalidate: vi.fn() } }, sidebarCounts: { get: { invalidate: vi.fn() } } }),
    bookingRequests: {
      list: { useQuery: () => ({ data: [], isLoading: false }) },
      sourceSummary: { useQuery: () => ({ data: [] }) },
      history: { useQuery: (_: unknown, opts: { enabled: boolean }) => ({ data: opts.enabled ? g.__history : undefined, isLoading: false }) },
      approve: { useMutation: () => ({ isPending: false, mutate: vi.fn() }) },
    },
  },
}));
vi.mock("@/components/DashboardLayout", () => ({ default: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("wouter", () => ({ Link: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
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
