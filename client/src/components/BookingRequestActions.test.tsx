import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

const approveMutate = vi.fn();
const declineMutate = vi.fn();
const inv = () => ({ invalidate: vi.fn() });

vi.mock("@/lib/trpc", () => ({
  trpc: {
    useUtils: () => ({
      clients: { getProfile: inv() },
      bookingRequests: { list: inv(), history: inv() },
      calendar: { getAppointments: inv() },
      sidebarCounts: { get: inv() },
    }),
    bookingRequests: {
      approve: { useMutation: () => ({ mutate: approveMutate, isPending: false }) },
      decline: { useMutation: () => ({ mutate: declineMutate, isPending: false }) },
    },
  },
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));
vi.mock("@/lib/timezone", () => ({ getActiveTimeZone: () => "Australia/Brisbane" }));

import { BookingRequestActions } from "./BookingRequestActions";

describe("BookingRequestActions (fix desk 0186)", () => {
  const props = {
    appointmentId: 42,
    scheduledStart: "2027-02-17T22:30:00.000Z",
    clientFirstName: "Sam",
    petNames: ["Rosie", "Theodore"],
  };

  it("approves the request from the client card", () => {
    render(<BookingRequestActions {...props} />);
    fireEvent.click(screen.getByRole("button", { name: /Approve Rosie & Theodore/ }));
    expect(approveMutate).toHaveBeenCalledWith({ appointmentId: 42 });
  });

  it("declines with the salon's usual text, which staff can change", () => {
    render(<BookingRequestActions {...props} />);
    fireEvent.click(screen.getByRole("button", { name: /Decline Rosie & Theodore/ }));
    const box = screen.getByLabelText("Text to the client") as HTMLTextAreaElement;
    expect(box.value).toMatch(/^Hi Sam, at this time/);
    fireEvent.change(box, { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Decline, no text" }));
    expect(declineMutate).toHaveBeenCalledWith({ appointmentId: 42, text: "" });
  });
});
