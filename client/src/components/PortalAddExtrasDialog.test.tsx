import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/lib/trpc", () => ({
  trpc: {
    clientPortal: {
      bookingOptions: {
        useQuery: () => ({
          data: {
            pets: [{ id: 7, planState: "none", membershipTier: null, weightKg: 10 }],
            addOns: [{ id: 1, name: "Teeth Ultra Clean + Anal Gland Pack", price: "80.00" }],
          },
        }),
      },
      addExtras: { useMutation: () => ({ mutate: vi.fn(), isPending: false }) },
    },
  },
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { PortalAddExtrasDialog } from "./PortalBooking";

describe("PortalAddExtrasDialog (fix desk 0185)", () => {
  it("tells the client which extras are already on the booking", () => {
    render(
      <PortalAddExtrasDialog
        appointment={{ id: 1, petId: 7, petName: "Leo", addOns: [{ name: "Teeth Ultra Clean + Anal Gland Pack", quantity: 1 }] }}
        onClose={() => {}}
        onAdded={() => {}}
      />,
    );
    expect(screen.getByTestId("portal-extras-already-on")).toHaveTextContent(
      "Already on this booking: Teeth Ultra Clean + Anal Gland Pack",
    );
  });

  it("says nothing extra for a booking with no extras yet", () => {
    render(<PortalAddExtrasDialog appointment={{ id: 2, petId: 7, petName: "Leo" }} onClose={() => {}} onAdded={() => {}} />);
    expect(screen.queryByTestId("portal-extras-already-on")).toBeNull();
  });
});
