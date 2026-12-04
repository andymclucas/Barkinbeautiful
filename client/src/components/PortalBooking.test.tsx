import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const createBooking = vi.fn();
const g = globalThis as any;

const nextAvailable = vi.fn();
vi.mock("@/lib/trpc", () => ({
  trpc: {
    useUtils: () => ({ clientPortal: { bookingNextAvailable: { fetch: (i: unknown) => nextAvailable(i) } } }),
    clientPortal: {
      bookingOptions: { useQuery: () => ({ data: g.__options }) },
      bookingSlots: { useQuery: () => ({ data: g.__slots ?? [], isLoading: false }) },
      createBooking: { useMutation: () => ({ isPending: false, mutate: (i: unknown) => createBooking(i) }) },
      addExtras: { useMutation: () => ({ isPending: false, mutate: vi.fn() }) },
    },
  },
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/components/DateField", () => ({
  DateField: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <input aria-label="Date" value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));

import { PortalBookingDialog, PortalBookCard } from "./PortalBooking";

const OPTIONS = {
  enabled: true,
  bufferMinutes: 30,
  pets: [
    { id: 1, name: "Penny", weightKg: 7, sizeBand: "small", planState: "covered", memberService: "styled_groom" },
    { id: 2, name: "Louie", weightKg: 9, sizeBand: "small", planState: "none", memberService: null },
    { id: 3, name: "Bruce", weightKg: 30, sizeBand: "large", planState: "on_plan_not_usable", memberService: null },
  ],
  services: [
    { petId: 1, services: [{ serviceType: "styled_groom", label: "Styled groom", minutes: 150, price: "0.00" }] },
    { petId: 2, services: [
      { serviceType: "classic_groom", label: "Classic groom", minutes: 120, price: "85.00" },
      { serviceType: "bath_only", label: "Bath and dry", minutes: 60, price: "45.00" },
    ] },
    { petId: 3, services: [] },
  ],
  addOns: [{ id: 9, name: "Teeth clean", description: null, price: "15.00" }],
  groomers: [{ id: 5, name: "Ash" }],
};

describe("PortalBookingDialog", () => {
  beforeEach(() => { createBooking.mockClear(); g.__options = OPTIONS; g.__slots = []; });
  const user = () => userEvent.setup({ delay: null });

  it("books a member's dog for its plan's groom, with extras charged on top (ticket 0128)", async () => {
    g.__slots = [{ scheduledStart: "2026-12-02T00:00:00.000Z", scheduledEnd: "2026-12-02T02:30:00.000Z", durationMinutes: 150 }];
    render(<PortalBookingDialog open onClose={() => {}} onBooked={() => {}} />);
    const u = user();
    await u.click(screen.getByRole("button", { name: "Penny" }));
    expect(screen.getByText(/included in your membership/)).toBeInTheDocument();
    expect(screen.getByText(/Extras are charged at the prices shown/)).toBeInTheDocument();
    await u.type(screen.getByLabelText("Date"), "2026-12-02");
    await u.click(screen.getByRole("button", { name: "10:00 am" }));
    await u.click(screen.getByRole("checkbox", { name: /Teeth clean/ }));
    expect(screen.getByTestId("total-bar")).toHaveTextContent(/Estimated total\s*\$15\.00\s*Groom included in your membership/);
    await u.click(screen.getByRole("button", { name: "Book now" }));
    expect(createBooking).toHaveBeenCalledWith(expect.objectContaining({ dogs: [{ petId: 1, serviceType: "styled_groom" }], addOnIds: [9] }));
  });

  it("shows a Platinum member's extras as included at $0", async () => {
    g.__options = { ...OPTIONS, pets: OPTIONS.pets.map((p) => (p.id === 1 ? { ...p, membershipTier: "platinum" } : p)) };
    g.__slots = [{ scheduledStart: "2026-12-02T00:00:00.000Z", scheduledEnd: "2026-12-02T02:30:00.000Z", durationMinutes: 150 }];
    render(<PortalBookingDialog open onClose={() => {}} onBooked={() => {}} />);
    const u = user();
    await u.click(screen.getByRole("button", { name: "Penny" }));
    expect(screen.getByText("Extras are included with your membership.")).toBeInTheDocument();
    await u.type(screen.getByLabelText("Date"), "2026-12-02");
    await u.click(screen.getByRole("button", { name: "10:00 am" }));
    await u.click(screen.getByRole("checkbox", { name: /Teeth clean/ }));
    expect(screen.getByTestId("total-bar")).toHaveTextContent(/Estimated total\s*Included/);
  });

  it("lets a dog with no plan choose a service and extras, and shows the estimate", async () => {
    g.__slots = [{ scheduledStart: "2026-12-02T00:00:00.000Z", scheduledEnd: "2026-12-02T01:00:00.000Z", durationMinutes: 60 }];
    render(<PortalBookingDialog open onClose={() => {}} onBooked={() => {}} />);
    const u = user();
    await u.click(screen.getByRole("button", { name: "Louie" }));
    await u.click(screen.getByRole("button", { name: /Bath and dry/ }));
    await u.type(screen.getByLabelText("Date"), "2026-12-02");
    await u.click(screen.getByRole("button", { name: "10:00 am" }));
    await u.click(screen.getByRole("checkbox", { name: /Teeth clean/ }));
    expect(screen.getByTestId("total-bar")).toHaveTextContent(/Estimated total\s*\$60\.00/);
    await u.click(screen.getByRole("checkbox", { name: /price may change on the day/ }));
    await u.click(screen.getByRole("button", { name: "Book now" }));
    expect(createBooking).toHaveBeenCalledWith(expect.objectContaining({ dogs: [{ petId: 2, serviceType: "bath_only" }], addOnIds: [9], staffId: null, acceptedPriceTerms: true }));
  });

  it("lets the client pick a groomer with one tap, and books with them (ticket 0140)", async () => {
    g.__options = { ...OPTIONS, groomers: [{ id: 5, name: "Ash" }, { id: 6, name: "Megs" }] };
    g.__slots = [{ scheduledStart: "2026-12-02T00:00:00.000Z", scheduledEnd: "2026-12-02T02:00:00.000Z", durationMinutes: 120 }];
    render(<PortalBookingDialog open onClose={() => {}} onBooked={() => {}} />);
    const u = user();
    await u.click(screen.getByRole("button", { name: "Louie" }));
    await u.click(screen.getByRole("button", { name: /Classic groom/ }));
    expect(screen.getByRole("button", { name: "No preference" })).toHaveAttribute("aria-pressed", "true");
    await u.click(screen.getByRole("button", { name: "Megs" }));
    expect(screen.getByRole("button", { name: "Megs" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "No preference" })).toHaveAttribute("aria-pressed", "false");
    await u.type(screen.getByLabelText("Date"), "2026-12-02");
    await u.click(screen.getByRole("button", { name: "10:00 am" }));
    await u.click(screen.getByRole("checkbox", { name: /price may change on the day/ }));
    await u.click(screen.getByRole("button", { name: "Book now" }));
    expect(createBooking).toHaveBeenCalledWith(expect.objectContaining({ dogs: [{ petId: 2, serviceType: "classic_groom" }], staffId: 6 }));
  });

  it("jumps to the next free time with one press", async () => {
    nextAvailable.mockResolvedValue({ date: "2026-12-09", scheduledStart: "2026-12-09T01:00:00.000Z", staffId: 5 });
    g.__slots = [{ scheduledStart: "2026-12-09T01:00:00.000Z", scheduledEnd: "2026-12-09T03:00:00.000Z", durationMinutes: 120 }];
    render(<PortalBookingDialog open onClose={() => {}} onBooked={() => {}} />);
    const u = user();
    await u.click(screen.getByRole("button", { name: "Louie" }));
    await u.click(screen.getByRole("button", { name: /Classic groom/ }));
    await u.click(screen.getByRole("button", { name: "Book next available" }));
    expect(nextAvailable).toHaveBeenCalledWith(expect.objectContaining({ dogs: [{ petId: 2, serviceType: "classic_groom" }], staffId: null }));
    expect(await screen.findByText(/Wednesday 9 December at 11:00 am/)).toBeInTheDocument();
    await u.click(screen.getByRole("checkbox", { name: /price may change on the day/ }));
    await u.click(screen.getByRole("button", { name: "Book now" }));
    expect(createBooking).toHaveBeenCalledWith(expect.objectContaining({ dogs: [{ petId: 2, serviceType: "classic_groom" }], scheduledStart: new Date("2026-12-09T01:00:00.000Z") }));
  });

  it("books two dogs together, each with its own service, at one drop-off (ticket 0111)", async () => {
    g.__slots = [{ scheduledStart: "2026-12-02T00:00:00.000Z", scheduledEnd: "2026-12-02T04:30:00.000Z", durationMinutes: 150 }];
    render(<PortalBookingDialog open onClose={() => {}} onBooked={() => {}} />);
    const u = user();
    await u.click(screen.getByRole("button", { name: "Penny" }));
    await u.click(screen.getByRole("button", { name: "Louie" }));
    expect(screen.getByText(/dropped off together/)).toBeInTheDocument();
    // Penny's plan groom is chosen for her; Louie still needs a service.
    expect(screen.queryByLabelText("Groomer")).not.toBeInTheDocument();
    await u.click(screen.getByRole("button", { name: /Classic groom/ }));
    // Extras are added per dog afterwards, not on a booking for two.
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    await u.type(screen.getByLabelText("Date"), "2026-12-02");
    await u.click(screen.getByRole("button", { name: "10:00 am" }));
    expect(screen.getByTestId("booking-summary")).toHaveTextContent("Penny · Styled groom · included");
    expect(screen.getByTestId("booking-summary")).toHaveTextContent("Louie · Classic groom");
    expect(screen.getByTestId("total-bar")).toHaveTextContent(/Estimated total\s*\$85\.00/);
    await u.click(screen.getByRole("checkbox", { name: /price may change on the day/ }));
    await u.click(screen.getByRole("button", { name: "Book 2 dogs" }));
    expect(createBooking).toHaveBeenCalledWith(expect.objectContaining({
      dogs: [{ petId: 1, serviceType: "styled_groom" }, { petId: 2, serviceType: "classic_groom" }],
      addOnIds: [],
    }));
  });

  it("asks a priced booking to agree the price can change with the dog's weight (Andy, 01/12/2026)", async () => {
    g.__slots = [{ scheduledStart: "2026-12-02T00:00:00.000Z", scheduledEnd: "2026-12-02T02:00:00.000Z", durationMinutes: 120 }];
    render(<PortalBookingDialog open onClose={() => {}} onBooked={() => {}} />);
    const u = user();
    await u.click(screen.getByRole("button", { name: "Louie" }));
    await u.click(screen.getByRole("button", { name: /Classic groom/ }));
    await u.type(screen.getByLabelText("Date"), "2026-12-02");
    await u.click(screen.getByRole("button", { name: "10:00 am" }));
    expect(screen.getByTestId("price-terms")).toHaveTextContent("weight and coat at their last visit");
    expect(screen.getByRole("button", { name: "Book now" })).toBeDisabled();
    // Beside the button, so a phone shows it with Book now (ticket 0139).
    expect(screen.getByTestId("total-bar")).toContainElement(screen.getByRole("checkbox", { name: /price may change on the day/ }));
    expect(screen.getByTestId("total-bar")).toHaveTextContent("Tick this to book.");
    await u.click(screen.getByRole("checkbox", { name: /price may change on the day/ }));
    expect(screen.getByRole("button", { name: "Book now" })).toBeEnabled();
    expect(screen.getByTestId("total-bar")).not.toHaveTextContent("Tick this to book.");
  });

  it("does not ask a member whose groom is covered", async () => {
    g.__slots = [{ scheduledStart: "2026-12-02T00:00:00.000Z", scheduledEnd: "2026-12-02T02:30:00.000Z", durationMinutes: 150 }];
    render(<PortalBookingDialog open onClose={() => {}} onBooked={() => {}} />);
    const u = user();
    await u.click(screen.getByRole("button", { name: "Penny" }));
    await u.type(screen.getByLabelText("Date"), "2026-12-02");
    await u.click(screen.getByRole("button", { name: "10:00 am" }));
    expect(screen.queryByTestId("price-terms")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Book now" })).toBeEnabled();
  });

  it("will not book a pair when one of the dogs cannot be booked online", async () => {
    render(<PortalBookingDialog open onClose={() => {}} onBooked={() => {}} />);
    const u = user();
    await u.click(screen.getByRole("button", { name: "Louie" }));
    await u.click(screen.getByRole("button", { name: "Bruce" }));
    await u.click(screen.getByRole("button", { name: /Classic groom/ }));
    expect(screen.queryByLabelText("Groomer")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Book 2 dogs" })).toBeDisabled();
  });

  it("taking a dog back out leaves a one-dog booking", async () => {
    render(<PortalBookingDialog open onClose={() => {}} onBooked={() => {}} />);
    const u = user();
    await u.click(screen.getByRole("button", { name: "Louie" }));
    await u.click(screen.getByRole("button", { name: "Penny" }));
    await u.click(screen.getByRole("button", { name: "Penny" }));
    expect(screen.queryByText(/dropped off together/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Book now" })).toBeInTheDocument();
  });

  it("sends a dog whose plan cannot be used to the salon", async () => {
    render(<PortalBookingDialog open onClose={() => {}} onBooked={() => {}} />);
    await user().click(screen.getByRole("button", { name: "Bruce" }));
    expect(screen.getByText(/can't be booked online at the moment/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Book now" })).toBeDisabled();
  });
});

describe("PortalBookCard", () => {
  it("is hidden when the salon has online booking off", () => {
    g.__options = { ...OPTIONS, enabled: false };
    const { container } = render(<PortalBookCard onBook={() => {}} />);
    expect(container).toBeEmptyDOMElement();
  });
  it("is hidden on a staff preview", () => {
    g.__options = OPTIONS;
    const { container } = render(<PortalBookCard readOnly onBook={() => {}} />);
    expect(container).toBeEmptyDOMElement();
  });
});
