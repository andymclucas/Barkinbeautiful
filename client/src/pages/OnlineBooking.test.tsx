import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const nextAvailable = vi.fn();
const previewNextAvailable = vi.fn();
const slotQuery = vi.fn();
const anySlotQuery = vi.fn();
const createGuest = vi.fn();
const g = globalThis as any;
const toastError = vi.fn();

vi.mock("@/lib/trpc", () => {
  const groomers = [
    { id: 5, name: "Ash", role: "groomer", colourHex: "#8b5cf6", photoUrl: null, bio: null, services: null, maxDogsPerSlot: 1 },
    { id: 6, name: "Brooke", role: "groomer", colourHex: "#f59e0b", photoUrl: null, bio: null, services: null, maxDogsPerSlot: 1 },
  ];
  const idle = { isPending: false, mutate: vi.fn() };
  const create = { isPending: false, mutate: (i: unknown) => createGuest(i) };
  return {
    trpc: {
      useUtils: () => ({
        onlineBooking: {
          nextAvailable: { fetch: (i: unknown) => nextAvailable(i) },
          previewNextAvailable: { fetch: (i: unknown) => previewNextAvailable(i) },
        },
      }),
      onlineBooking: {
        listGroomerProfiles: { useQuery: () => ({ data: groomers, isLoading: false }) },
        listPreviewGroomerProfiles: { useQuery: () => ({ data: groomers, isLoading: false }) },
        createGuest: { useMutation: () => create },
        createPreviewGuest: { useMutation: () => idle },
        priceEstimate: { useQuery: () => ({ data: undefined, isLoading: false }) },
        listAvailableSlots: { useQuery: (input: unknown, opts: { enabled: boolean }) => { slotQuery(input, opts); return { data: [], isLoading: false }; } },
        listPreviewAvailableSlots: { useQuery: () => ({ data: [], isLoading: false }) },
        listAvailableSlotsAnyGroomer: { useQuery: (input: unknown, opts: { enabled: boolean }) => { anySlotQuery(input, opts); return { data: opts.enabled ? g.__anySlots ?? [] : undefined, isLoading: false }; } },
        listPreviewAvailableSlotsAnyGroomer: { useQuery: () => ({ data: [], isLoading: false }) },
        noTimesHelp: { useQuery: () => ({ data: { phone: "07 3823 4567", email: "hello@example.com", waitlistOpen: true } }) },
      },
      onlineBookingClosedDates: {
        forBookingPage: { useQuery: () => ({ data: g.__closedDates ?? [] }) },
        closedForBookingPage: { useQuery: () => ({ data: g.__closedToAll ?? [] }) },
      },
    },
  };
});
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: (m: string) => toastError(m) } }));
vi.mock("@/hooks/usePublicBrandTheme", () => ({ usePublicBrandTheme: () => ({ salonName: "Test Salon", logoUrl: null }) }));
vi.mock("@/components/SalonLogo", () => ({ SalonLogo: () => null }));
vi.mock("@/components/OnlineBookingEstimate", () => ({ OnlineBookingEstimate: () => null }));
vi.mock("@/components/DateField", () => ({
  DateField: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <input aria-label="Date" value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));

import OnlineBooking from "./OnlineBooking";
import { GROOMIGO_LOGO_ON_DARK } from "@/components/GroomigoLogo";

const FOUND = { date: "2026-12-09", scheduledStart: "2026-12-08T22:00:00.000Z", staffId: 6 };

beforeEach(() => {
  nextAvailable.mockReset();
  previewNextAvailable.mockReset();
  slotQuery.mockReset();
  anySlotQuery.mockReset();
  createGuest.mockReset();
  g.__anySlots = undefined;
  toastError.mockReset();
});

describe("Online booking: Powered by Groomigo", () => {
  it("shows the standard Groomigo logo at the top and again at the bottom", () => {
    render(<OnlineBooking />);
    const marks = screen.getAllByTestId("powered-by-groomigo");
    expect(marks).toHaveLength(2);
    for (const mark of marks) {
      expect(mark).toHaveTextContent("Powered by");
      // The white-lettered drawing, because the page is always dark.
      const logo = mark.querySelector("img");
      expect(logo?.getAttribute("src")).toBe(GROOMIGO_LOGO_ON_DARK);
      // The link carries the name; the logo inside it is decorative.
      expect(logo?.getAttribute("alt")).toBe("");
      // Opens Groomigo's website in a new tab (Andy, 01/12/2026).
      expect(mark.tagName).toBe("A");
      expect(mark).toHaveAttribute("href", "https://groomigo.com.au/");
      expect(mark).toHaveAttribute("target", "_blank");
      expect(mark).toHaveAttribute("rel", "noopener noreferrer");
      expect(mark).toHaveAccessibleName(/Powered by Groomigo/);
    }
    // One in the page header, one in the footer.
    expect(marks[0].closest("header")).not.toBeNull();
    expect(marks[1].closest("footer")).not.toBeNull();
  });
});

describe("Online booking: Find next available", () => {
  it("cannot be pressed until the dog's weight is entered", async () => {
    const u = userEvent.setup();
    render(<OnlineBooking />);
    const button = screen.getByRole("button", { name: "Find next available" });
    expect(button).toBeDisabled();
    await u.type(screen.getByPlaceholderText("e.g. 14.5"), "8");
    expect(button).toBeEnabled();
  });

  it("with no groomer chosen, searches all of them and lands on No preferred groomer with the time filled in", async () => {
    nextAvailable.mockResolvedValue(FOUND);
    const u = userEvent.setup();
    render(<OnlineBooking />);
    await u.type(screen.getByPlaceholderText("e.g. 14.5"), "8");
    await u.click(screen.getByRole("button", { name: "Find next available" }));

    expect(nextAvailable).toHaveBeenCalledWith({ staffId: null, serviceType: "classic_groom", petWeightKg: 8 });
    // The time, and the groomer who is free then (staff 6 is Brooke).
    expect(await screen.findByText(/Selected time:.* with Brooke/)).toBeInTheDocument();
    expect(screen.getByLabelText("Date")).toHaveValue("2026-12-09");
    expect(screen.getByRole("button", { name: /No preferred groomer/ })).toHaveAttribute("aria-pressed", "true");
    // The day's other times are loaded across every groomer, not for one.
    const [lastInput, lastOpts] = anySlotQuery.mock.calls.at(-1)!;
    expect(lastInput).toMatchObject({ date: "2026-12-09", petWeightKg: 8, serviceType: "classic_groom" });
    expect(lastOpts.enabled).toBe(true);
    expect(slotQuery.mock.calls.at(-1)![1].enabled).toBe(false);
  });

  it("with a groomer chosen, searches only that groomer", async () => {
    nextAvailable.mockResolvedValue({ ...FOUND, staffId: 5 });
    const u = userEvent.setup();
    render(<OnlineBooking />);
    await u.click(screen.getByRole("button", { name: /Ash/ }));
    await u.type(screen.getByPlaceholderText("e.g. 14.5"), "8");
    await u.click(screen.getByRole("button", { name: "Find next available" }));
    expect(nextAvailable).toHaveBeenCalledWith({ staffId: 5, serviceType: "classic_groom", petWeightKg: 8 });
  });

  // Ticket 0147: a panel that stays, with the waitlist and the salon's
  // phone and email, instead of a toast that vanished.
  it("says so, offers the waitlist and the salon's contacts, and selects nothing, when no time is free", async () => {
    nextAvailable.mockResolvedValue(null);
    const u = userEvent.setup();
    render(<OnlineBooking />);
    await u.type(screen.getByPlaceholderText("e.g. 14.5"), "8");
    await u.click(screen.getByRole("button", { name: "Find next available" }));
    expect(await screen.findByText("No free times in the next 3 months")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Join the waitlist" })).toHaveAttribute("href", "/waitlist");
    expect(screen.getByRole("link", { name: /07 3823 4567/ })).toBeInTheDocument();
    expect(screen.queryByText(/Selected time:/)).not.toBeInTheDocument();
    expect(screen.getByLabelText("Date")).toHaveValue("");
  });

  it("uses the preview search on the admin preview page", async () => {
    previewNextAvailable.mockResolvedValue(FOUND);
    const u = userEvent.setup();
    render(<OnlineBooking previewMode />);
    await u.type(screen.getByPlaceholderText("e.g. 14.5"), "8");
    await u.click(screen.getByRole("button", { name: "Find next available" }));
    expect(previewNextAvailable).toHaveBeenCalled();
    expect(nextAvailable).not.toHaveBeenCalled();
  });
});

describe("Online booking: No preferred groomer", () => {
  const fill = async (u: ReturnType<typeof userEvent.setup>) => {
    await u.type(screen.getByPlaceholderText("e.g. 14.5"), "8");
    await u.type(screen.getByLabelText("Date"), "2026-12-09");
  };

  it("is offered first, ahead of the named groomers", () => {
    render(<OnlineBooking />);
    const cards = screen.getByLabelText("Available groomers").querySelectorAll("button");
    expect(cards[0]).toHaveTextContent("No preferred groomer");
    expect(cards[0]).toHaveAttribute("aria-pressed", "false");
    expect(cards).toHaveLength(3);
  });

  it("lists the day's times across every groomer", async () => {
    g.__anySlots = [{ scheduledStart: "2026-12-08T22:00:00.000Z", scheduledEnd: "2026-12-09T00:00:00.000Z", durationMinutes: 120, staffId: 5 }];
    const u = userEvent.setup();
    render(<OnlineBooking />);
    await u.click(screen.getByRole("button", { name: /No preferred groomer/ }));
    await fill(u);
    const [input, opts] = anySlotQuery.mock.calls.at(-1)!;
    expect(input).toEqual({ serviceType: "classic_groom", petWeightKg: 8, date: "2026-12-09" });
    expect(opts.enabled).toBe(true);
    // The single-groomer list is not asked for a groomer that was never chosen.
    expect(slotQuery.mock.calls.every(([, o]) => o.enabled === false)).toBe(true);
  });

  it("books the chosen time with the groomer who is free then", async () => {
    g.__anySlots = [{ scheduledStart: "2026-12-08T22:00:00.000Z", scheduledEnd: "2026-12-09T00:00:00.000Z", durationMinutes: 120, staffId: 5 }];
    const u = userEvent.setup();
    const { container } = render(<OnlineBooking />);
    await u.click(screen.getByRole("button", { name: /No preferred groomer/ }));
    await fill(u);
    const request = screen.getByRole("button", { name: "Check my booking" });
    // A time has to be picked before there is a groomer to book with.
    expect(request).toBeDisabled();

    const times = Array.from(container.querySelectorAll("button")).filter((b) => /^\d{1,2}:\d{2}/.test(b.textContent ?? ""));
    expect(times).toHaveLength(1);
    await u.click(times[0]);
    expect(screen.getByText(/Selected time:.* with Ash/)).toBeInTheDocument();

    const text = Array.from(container.querySelectorAll("input")).filter((i) => !i.getAttribute("aria-label") && i.type !== "number");
    await u.type(text[0], "Sarah");
    await u.type(text[1], "Jones");
    await u.type(text[2], "0400000000");
    // Email and address are required answers (ticket 0104, 29/11/2026).
    await u.type(text[5], "Bella");
    // Breed is a required answer (ticket 0103, 29/11/2026).
    await u.type(text[6], "Cavoodle");
    expect(request).toBeDisabled();
    await u.type(text[3], "sarah@example.com");
    expect(request).toBeDisabled();
    await u.type(text[4], "1 Main St, Bundaberg");
    expect(request).toBeEnabled();
    await u.click(request);
    // The check step comes first (27/11/2026): nothing is sent until Yes.
    expect(createGuest).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Check your booking" })).toBeInTheDocument();
    // The groomer who is free then, not "First available".
    expect(within(screen.getByRole("dialog", { name: "Check your booking" })).getByText(/Ash/)).toBeInTheDocument();
    await u.click(screen.getByRole("button", { name: "Yes, send my request" }));
    expect(createGuest).toHaveBeenCalledWith(expect.objectContaining({ staffId: 5, firstName: "Sarah", petName: "Bella", breed: "Cavoodle", email: "sarah@example.com", address: "1 Main St, Bundaberg", weightKg: 8 }));
  });

  it("with it chosen, Find next available searches every groomer", async () => {
    nextAvailable.mockResolvedValue(FOUND);
    const u = userEvent.setup();
    render(<OnlineBooking />);
    await u.click(screen.getByRole("button", { name: /No preferred groomer/ }));
    await u.type(screen.getByPlaceholderText("e.g. 14.5"), "8");
    await u.click(screen.getByRole("button", { name: "Find next available" }));
    expect(nextAvailable).toHaveBeenCalledWith({ staffId: null, serviceType: "classic_groom", petWeightKg: 8 });
  });
});

describe("Online booking: days closed to new clients (ticket 0166)", () => {
  it("shows the message on a closed day and not on an open one", async () => {
    g.__closedDates = ["2026-12-22"];
    const u = userEvent.setup();
    render(<OnlineBooking />);
    const date = screen.getByRole("textbox", { name: "Date" });
    await u.type(date, "2026-12-21");
    expect(screen.queryByTestId("closed-to-new-clients")).not.toBeInTheDocument();
    await u.clear(date);
    await u.type(date, "2026-12-22");
    expect(screen.getByTestId("closed-to-new-clients")).toHaveTextContent("This day is for our regular clients. New clients, please choose another day.");
    g.__closedDates = undefined;
  });
});

describe("Online booking: days closed to everyone (22/12/2026)", () => {
  it("says online bookings are closed that day", async () => {
    g.__closedToAll = ["2027-01-05"];
    g.__closedDates = ["2027-01-05"];
    const u = userEvent.setup();
    render(<OnlineBooking />);
    const date = screen.getByRole("textbox", { name: "Date" });
    await u.type(date, "2027-01-04");
    expect(screen.queryByTestId("closed-to-everyone")).not.toBeInTheDocument();
    await u.clear(date);
    await u.type(date, "2027-01-05");
    expect(screen.getByTestId("closed-to-everyone")).toHaveTextContent("Online bookings are closed on this day.");
    expect(screen.queryByTestId("closed-to-new-clients")).not.toBeInTheDocument();
    g.__closedToAll = undefined;
    g.__closedDates = undefined;
  });
});
