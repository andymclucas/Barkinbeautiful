import type { ComponentProps } from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within, fireEvent } from "@testing-library/react";

const catalogue = [
  { id: 10, name: "Full Groom (Classic) - New Client - Small", legacyServiceType: "classic_groom", weightBand: "0-10kg", priceMode: "fixed", priceAud: "145.00", sortOrder: 10 },
  { id: 15, name: "Full Groom (Classic) - Regular Client - Small", legacyServiceType: "classic_groom", weightBand: "0-10kg", priceMode: "fixed", priceAud: "125.00", sortOrder: 15 },
  { id: 30, name: "Full Groom (Styled) - New Client - Small", legacyServiceType: "styled_groom", weightBand: "0-10kg", priceMode: "fixed", priceAud: "180.00", sortOrder: 30 },
];
const addOnCatalogue = [
  { id: 52, name: "Teeth Ultra Clean", priceMode: "fixed", priceAud: "65.00" },
  { id: 53, name: "Colour / Dye", priceMode: "quote", priceAud: null },
];

let contextPets: unknown[] = [];

vi.mock("@/lib/trpc", () => ({
  trpc: {
    useUtils: () => ({
      bookingPricing: { context: { invalidate: vi.fn() } },
      pets: { listByClient: { invalidate: vi.fn() } },
    }),
    bookingPricing: {
      catalogue: { useQuery: () => ({ data: catalogue, isLoading: false }) },
      context: { useQuery: () => ({ data: { pets: contextPets }, isLoading: false }) },
    },
    appointmentAddOns: { catalogue: { useQuery: () => ({ data: addOnCatalogue, isLoading: false }) } },
    pets: { updateSizeBand: { useMutation: () => ({ mutate: vi.fn(), isPending: false }) } },
  },
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { BookingPetPricing, type StagedAddOn } from "./BookingPetPricing";

const pet = (petId: number, name: string, tier = "new") => ({
  petId, name, breed: "Pomeranian", weightKg: null, sizeBand: "small",
  sizeBandSource: "manual", membershipTier: null, tier, last: null,
});

const extra = (name: string, displayPrice: string): StagedAddOn => ({
  pricingServiceId: 52, quantity: 1, name, displayPrice,
});

type PricingProps = ComponentProps<typeof BookingPetPricing>;

function renderPricing(over: Partial<PricingProps> = {}) {
  const props: PricingProps = {
    clientId: 1,
    petIds: [100],
    serviceType: "classic_groom",
    membershipCovered: false,
    priceByPetId: { "100": "145.00" },
    onPricesChange: vi.fn(),
    addOnsByPetId: {},
    onAddOnsChange: vi.fn(),
    onServiceTypeChange: vi.fn(),
    ...over,
  };
  return { props, ...render(<BookingPetPricing {...props} />) };
}

describe("BookingPetPricing daycare hourly rate (Andy, 24/11/2026)", () => {
  beforeEach(() => { contextPets = [pet(100, "Teddy"), pet(200, "Bella")]; });

  it("prices every daycare dog from the rate staff type and the booking's length", () => {
    const onPricesChange = vi.fn();
    renderPricing({ petIds: [100, 200], serviceType: "daycare", priceByPetId: {}, durationMinutes: 90, onPricesChange });
    fireEvent.change(screen.getByLabelText("Daycare hourly rate"), { target: { value: "10" } });
    expect(screen.getByText("× 1.5 hours = $15.00 per dog")).toBeInTheDocument();
    expect(onPricesChange).toHaveBeenLastCalledWith({ "100": "15.00", "200": "15.00" });
  });

  it("is not shown for a groom", () => {
    renderPricing({ serviceType: "classic_groom", durationMinutes: 90 });
    expect(screen.queryByLabelText("Daycare hourly rate")).not.toBeInTheDocument();
  });

  it("asks for times before it can work out a price", () => {
    renderPricing({ petIds: [100], serviceType: "daycare", priceByPetId: {}, durationMinutes: null });
    expect(screen.getByText("Set the start and end time to work out the price")).toBeInTheDocument();
  });
});

describe("BookingPetPricing", () => {
  beforeEach(() => { contextPets = [pet(100, "Teddy")]; });

  it("prices the dog from the catalogue", () => {
    renderPricing();
    expect(screen.getByText("Teddy")).toBeInTheDocument();
    expect(screen.getByText("Total $145.00")).toBeInTheDocument();
  });

  it("prices a dog with a service of its own from that service, and leaves the other dog alone", () => {
    // Lauren, 18/11/2026: one styled, one classic. Bella's price was
    // typed by hand; giving Teddy a styled cut must not wipe it.
    contextPets = [pet(100, "Teddy"), pet(200, "Bella")];
    const onPricesChange = vi.fn();
    const base = { petIds: [100, 200], priceByPetId: { "100": "145.00", "200": "99.00" }, onPricesChange };
    const { props, rerender } = renderPricing(base);
    onPricesChange.mockClear();
    rerender(<BookingPetPricing {...props} serviceByPetId={{ "100": "styled_groom" }} />);
    expect(onPricesChange).toHaveBeenCalledTimes(1);
    expect(onPricesChange).toHaveBeenCalledWith({ "100": "180.00", "200": "99.00" });
  });

  it("empties the box when a dog's own service has no listed price", () => {
    contextPets = [pet(100, "Teddy"), pet(200, "Bella")];
    const onPricesChange = vi.fn();
    const { props, rerender } = renderPricing({ petIds: [100, 200], priceByPetId: { "100": "145.00", "200": "145.00" }, onPricesChange });
    onPricesChange.mockClear();
    rerender(<BookingPetPricing {...props} serviceByPetId={{ "200": "bath_only" }} />);
    expect(onPricesChange).toHaveBeenCalledWith({ "100": "145.00" });
  });

  it("prices only the covered dog at nil when the membership does not cover them all", () => {
    // One dog on a plan having its cut, the dog beside it a bath.
    contextPets = [pet(100, "Teddy"), pet(200, "Bella")];
    renderPricing({ petIds: [100, 200], priceByPetId: { "100": "145.00", "200": "60.00" }, coveredPetIds: [100] });
    expect(screen.getByText(/Teddy.s groom is covered by the membership/)).toBeInTheDocument();
    expect(screen.queryByText(/Bella.s groom is covered/)).toBeNull();
    expect(screen.getByText("Total $60.00")).toBeInTheDocument();
  });

  it("counts the extras in the total", () => {
    // The bug Andy caught: "Total $145.00" sat above three add-ons worth
    // $180. The figure staff read out to the client was short by all of it.
    renderPricing({
      addOnsByPetId: {
        "100": [extra("Teeth Brushing", "35.00"), extra("Teeth Ultra Clean", "65.00"), extra("Teeth Pack", "80.00")],
      },
    });
    expect(screen.getByText("Total $325.00")).toBeInTheDocument();
  });

  it("charges extras on a membership groom", () => {
    // The weekly payment covers the cut, not the de-matt done on the day.
    renderPricing({
      membershipCovered: true,
      addOnsByPetId: { "100": [extra("Anal Glands", "35.00")] },
    });
    expect(screen.getByText(/Covered by membership/)).toBeInTheDocument();
  });

  it("gives every dog its own extras picker", () => {
    // This pinned the opposite until 19/10: one shared picker with a
    // dropdown saying which dog. The dropdown kept its last choice, and
    // a de-matt on the wrong Cavoodle is a real charge on a real
    // invoice, so the picker moved inside each dog's box.
    contextPets = [pet(100, "Teddy"), pet(200, "Bella")];
    renderPricing({ petIds: [100, 200], priceByPetId: { "100": "145.00", "200": "145.00" } });
    expect(screen.getAllByText("Add an extra…")).toHaveLength(2);
  });

  it("names the dog each picker belongs to", () => {
    // The box is the signal, and the label says it in words too — one
    // dog's extras must never read as another's.
    contextPets = [pet(100, "Teddy"), pet(200, "Bella")];
    renderPricing({ petIds: [100, 200], priceByPetId: { "100": "145.00", "200": "145.00" } });
    expect(screen.getByText("Extras for Teddy")).toBeInTheDocument();
    expect(screen.getByText("Extras for Bella")).toBeInTheDocument();
  });

  it("no longer asks which dog an extra is for", () => {
    // Nothing to ask: the picker adds to the dog whose box it is in.
    contextPets = [pet(100, "Teddy"), pet(200, "Bella")];
    renderPricing({ petIds: [100, 200], priceByPetId: { "100": "145.00", "200": "145.00" } });
    expect(screen.queryByLabelText("Which dog the extra is for")).not.toBeInTheDocument();
  });

  it("shows each extra against the dog it belongs to", () => {
    contextPets = [pet(100, "Teddy"), pet(200, "Bella")];
    renderPricing({
      petIds: [100, 200],
      priceByPetId: { "100": "145.00", "200": "145.00" },
      addOnsByPetId: { "200": [extra("Teeth Ultra Clean", "65.00")] },
    });
    expect(screen.getByText("Teeth Ultra Clean")).toBeInTheDocument();
    expect(screen.getByText("Total $355.00")).toBeInTheDocument();
  });

  it("warns rather than silently pricing a dog with no size on file", () => {
    contextPets = [{ ...pet(100, "Teddy"), sizeBand: null }];
    renderPricing({ priceByPetId: {} });
    expect(screen.getByText(/No weight on file/)).toBeInTheDocument();
  });

  it("says a dog still needs a price rather than showing a settled total", () => {
    renderPricing({ priceByPetId: {} });
    expect(screen.getByText(/a dog still needs a price/)).toBeInTheDocument();
  });
  /*
   * Lauren, 04/11/2026: "don't know why it chose $180.. that would be a
   * new/casual client price. but doesn't show a choice of pricing
   * tiers." The rates were on screen, inside a dropdown labelled "From
   * the price list", and she did not find them.
   */
  describe("the rate row", () => {
    const rateButton = (label: string) =>
      screen.getByRole("button", { name: new RegExp(`^${label}`) });

    it("shows every tier the price list carries, with its figure", () => {
      renderPricing();
      expect(rateButton("New client")).toHaveTextContent("$145.00");
      expect(rateButton("Regular client")).toHaveTextContent("$125.00");
    });

    it("says why the box holds the figure it does", () => {
      renderPricing();
      expect(screen.getByText("New client rate — no membership on file.")).toBeInTheDocument();
    });

    it("names the membership when the dog has one", () => {
      contextPets = [{ ...pet(100, "Teddy", "vip"), membershipTier: "gold" }];
      renderPricing({ priceByPetId: { "100": "110.00" } });
      expect(screen.getByText("VIP client rate — Gold membership.")).toBeInTheDocument();
    });

    it("repricing to another tier reports the new figure", () => {
      const { props } = renderPricing();
      fireEvent.click(rateButton("Regular client"));
      expect(props.onPricesChange).toHaveBeenCalledWith(
        expect.objectContaining({ "100": "125.00" }),
      );
    });

    /*
     * Three styled Regular cells are deliberately unset in the real
     * catalogue. A button that vanishes reads as a bug; a dead one reads
     * as "we don't price that".
     */
    it("leaves a tier the price list cannot quote visible and dead", () => {
      renderPricing({ serviceType: "styled_groom", priceByPetId: { "100": "180.00" } });
      expect(rateButton("New client")).toHaveTextContent("$180.00");
      expect(rateButton("VIP client")).toBeDisabled();
      expect(rateButton("VIP client")).toHaveTextContent("—");
    });

    it("offers no rate at all when the membership already covers the groom", () => {
      renderPricing({ membershipCovered: true });
      expect(screen.queryByRole("button", { name: /^New client/ })).not.toBeInTheDocument();
    });
  });
});

describe("BookingPetPricing: a regular non-member's last price (Andy, 01/12/2026)", () => {
  it("starts a regular non-member at what they paid last time for the service", () => {
    contextPets = [{ ...pet(100, "Cocoa"), lastPriceByService: { classic_groom: "110.00" } }];
    const onPricesChange = vi.fn();
    renderPricing({ priceByPetId: {}, onPricesChange });
    expect(onPricesChange).toHaveBeenLastCalledWith({ "100": "110.00" });
  });

  it("uses the price list when the dog has no price for that service yet", () => {
    contextPets = [{ ...pet(100, "Cocoa"), lastPriceByService: { fft: "88.00" } }];
    const onPricesChange = vi.fn();
    renderPricing({ priceByPetId: {}, onPricesChange });
    expect(onPricesChange).toHaveBeenLastCalledWith({ "100": "145.00" });
  });

  it("keeps a member on their tier's price", () => {
    contextPets = [{ ...pet(100, "Penny", "regular"), membershipTier: "bronze", lastPriceByService: { classic_groom: "90.00" } }];
    const onPricesChange = vi.fn();
    renderPricing({ priceByPetId: {}, onPricesChange });
    expect(onPricesChange).toHaveBeenLastCalledWith({ "100": "125.00" });
  });
});
