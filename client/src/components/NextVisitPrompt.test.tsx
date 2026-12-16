import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

const state = vi.hoisted(() => ({
  status: undefined as unknown,
  suggestion: undefined as unknown,
  rebookMutate: vi.fn(),
}));

vi.mock("@/lib/trpc", () => ({
  trpc: {
    useUtils: () => ({ calendar: { invalidate: vi.fn() } }),
    calendar: {
      nextVisitStatus: { useQuery: () => ({ data: state.status }) },
      rebookSuggestion: {
        useQuery: (_input: unknown, opts: { enabled: boolean }) =>
          ({ data: opts.enabled ? state.suggestion : undefined, isFetching: false }),
      },
      rebook: { useMutation: () => ({ mutate: state.rebookMutate, isPending: false }) },
    },
  },
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/confirmationToast", () => ({ toastBookingConfirmation: vi.fn() }));
vi.mock("@/lib/timezone", () => ({ getActiveTimeZone: () => "Australia/Brisbane" }));
vi.mock("@/components/RebookButton", () => ({
  RebookButton: ({ label }: { label?: string }) => <button type="button">{label ?? "Rebook"}</button>,
}));

import { NextVisitPrompt } from "./NextVisitPrompt";

/*
 * Lauren, 17/12/2026 (fix desk 0176): a prompt at check-out for clients
 * with no membership and no future booking, with one press to book.
 */
describe("NextVisitPrompt", () => {
  beforeEach(() => {
    state.rebookMutate.mockClear();
    state.suggestion = {
      intervalWeeks: 8,
      suggestedStart: "2027-02-10T23:00:00.000Z", // Thu 11 Feb, 9am Brisbane
    };
  });

  it("offers the next spot at their usual interval and books it in one press", () => {
    state.status = { isMember: false, nextBookingStart: null, prompt: { show: true } };
    render(<NextVisitPrompt appointmentId={5} />);
    expect(screen.getByText("No next booking")).toBeInTheDocument();
    expect(screen.getByText(/Every 8 weeks/)).toBeInTheDocument();
    expect(screen.getByText("Thu 11 Feb, 9am")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Other times" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Book it" }));
    expect(state.rebookMutate).toHaveBeenCalledWith({ appointmentId: 5, start: "2027-02-10T23:00:00.000Z" });
  });

  it("falls back to the rebook dialog when nothing is free", () => {
    state.status = { isMember: false, nextBookingStart: null, prompt: { show: true } };
    state.suggestion = { intervalWeeks: 8, suggestedStart: null };
    render(<NextVisitPrompt appointmentId={5} />);
    expect(screen.queryByRole("button", { name: "Book it" })).toBeNull();
    expect(screen.getByRole("button", { name: "Rebook" })).toBeInTheDocument();
  });

  it("shows the booking they already have instead of asking", () => {
    state.status = { isMember: false, nextBookingStart: "2027-02-10T23:00:00.000Z", prompt: { show: false, why: "already_booked" } };
    render(<NextVisitPrompt appointmentId={5} />);
    expect(screen.queryByText("No next booking")).toBeNull();
    expect(screen.getByText(/Next visit: Thu 11 Feb, 9am/)).toBeInTheDocument();
  });

  it("says nothing for a member", () => {
    state.status = { isMember: true, nextBookingStart: null, prompt: { show: false, why: "member" } };
    const { container } = render(<NextVisitPrompt appointmentId={5} />);
    expect(container).toBeEmptyDOMElement();
  });
});
