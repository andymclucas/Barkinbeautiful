/**
 * What a client may book for one of their own dogs from the portal.
 *
 * Andy, 24/11/2026: "Add in live booking system and adding add-on services
 * for clients to do themselves within the client portal." And on members:
 * "Members can book only what their membership covers. It will
 * automatically default to the service that is included in their
 * membership. If they require anything further, they need to contact the
 * salon."
 *
 * So there are three kinds of dog:
 * - covered by a plan that is in good standing: the plan's own groom, at
 *   no charge, and nothing else;
 * - on a plan that cannot be used right now (paused, awaiting payment,
 *   bookings suspended): nothing online, ring the salon;
 * - on no plan: any of the services below, with add-ons from the
 *   catalogue.
 */

export const PORTAL_BOOKING_SERVICES = ["classic_groom", "styled_groom", "bath_only", "deshed", "nail_trim"] as const;
export type PortalBookingService = (typeof PORTAL_BOOKING_SERVICES)[number];

export const PORTAL_BOOKING_SERVICE_LABELS: Record<PortalBookingService, string> = {
  classic_groom: "Classic groom",
  styled_groom: "Styled groom",
  bath_only: "Bath and dry",
  deshed: "De-shed",
  nail_trim: "Nail trim",
};

export type PlanState = "covered" | "on_plan_not_usable" | "none";

/** A plan's groom, as the service a booking carries. */
export function memberServiceFor(planServiceType: string | null | undefined): PortalBookingService {
  return planServiceType === "styled" ? "styled_groom" : "classic_groom";
}

export const MEMBER_EXTRAS_MESSAGE =
  "Your membership covers your dog's regular groom. For anything extra, please contact the salon.";

/**
 * Members may add extras in the portal (ticket 0128, 03/12/2026).
 *
 * Lauren: "can membership people add - add ons? I noticed it wouldn't let
 * them do it in their portal? It just needs to show that is what they pay
 * extra. Only Platinum & Diamond is where the Add ons are free." Andy, the
 * same morning, asked whether ALL add-ons are free on those two tiers:
 * "Yes, all free".
 *
 * Until then the portal refused every extra on a member's groom and sent
 * the client to the salon, although a member's extras have been charged on
 * the day since 07/10/2026. The groom stays covered; each extra is charged
 * at its list price, or nothing on Platinum and Diamond.
 */
export const TIERS_WITH_FREE_EXTRAS = ["platinum", "diamond"] as const;

/** Are this member's extras free? Only on an active Platinum or Diamond plan. */
export function memberExtrasFree(tier: string | null | undefined): boolean {
  return (TIERS_WITH_FREE_EXTRAS as readonly string[]).includes(String(tier ?? "").toLowerCase());
}

/**
 * What the client pays for one extra: the list price, or "0.00" for a
 * covered dog on a tier whose extras are free. A non-member, or a member
 * on any other tier, pays the list price.
 */
export function portalExtraPrice(listPrice: string, dog: { planState: PlanState; membershipTier: string | null }): string {
  return dog.planState === "covered" && memberExtrasFree(dog.membershipTier) ? "0.00" : listPrice;
}

/** The line under the extras picker for a member. */
export function memberExtrasNote(tier: string | null | undefined): string {
  return memberExtrasFree(tier)
    ? "Extras are included with your membership."
    : "Your membership covers the groom. Extras are charged at the prices shown.";
}
export const PLAN_NOT_USABLE_MESSAGE =
  "Your dog's membership can't be booked online at the moment. Please contact the salon.";

/**
 * The price terms a client agrees to when booking in the portal (Andy,
 * 01/12/2026: "Add in terms and conditions on the portal regarding a
 * difference in dog weight from last appt may result in increase or
 * decrease in price. Just to cover them"). Prompted by a dog booked at its
 * old weight, weighed 3 kg heavier on the day, and paid at the lower price.
 */
export const WEIGHT_PRICE_TERMS =
  "Prices are based on your dog's weight and coat at their last visit. If either has changed, the price may go up or down on the day. Any difference is paid at pickup or in your portal.";

/** The tick box beside the terms. */
export const WEIGHT_PRICE_TERMS_AGREE = "I understand the price may change on the day.";

/** What the booking's notes record when the client ticked it. */
export const WEIGHT_PRICE_TERMS_NOTE =
  "Client agreed when booking: the price may change on the day if the dog's weight or coat has changed since its last visit.";

/**
 * Whether a portal booking must have the price terms ticked: any booking
 * with a priced dog. A member's covered groom has no price to change.
 */
export function needsPriceTerms(dogs: ReadonlyArray<{ member: boolean }>): boolean {
  return dogs.some((d) => !d.member);
}

export type PortalBookingDecision =
  | { ok: true; serviceType: PortalBookingService; member: boolean; addOnIds: number[] }
  | { ok: false; message: string };

/**
 * Settles what a booking request turns into. The server calls this AFTER
 * it has worked out the plan state from the database, never from anything
 * the browser sent, so a member cannot talk their way into a priced
 * service or extras by editing the request.
 */
export function decidePortalBooking(input: {
  planState: PlanState;
  memberService: PortalBookingService | null;
  requestedService: string;
  addOnIds: readonly number[];
}): PortalBookingDecision {
  if (input.planState === "on_plan_not_usable") return { ok: false, message: PLAN_NOT_USABLE_MESSAGE };
  const addOnIds = Array.from(new Set(input.addOnIds.filter((id) => Number.isInteger(id) && id > 0)));
  if (addOnIds.length > 10) return { ok: false, message: "Please choose up to 10 extras." };
  if (input.planState === "covered") {
    // The plan decides the service, whatever was asked for. Extras are
    // allowed and charged on their own (ticket 0128; portalExtraPrice).
    return { ok: true, serviceType: input.memberService ?? "classic_groom", member: true, addOnIds };
  }
  if (!(PORTAL_BOOKING_SERVICES as readonly string[]).includes(input.requestedService)) {
    return { ok: false, message: "Please choose one of the services shown." };
  }
  return { ok: true, serviceType: input.requestedService as PortalBookingService, member: false, addOnIds };
}

/** An add-on a client can pick: active, and with a list price to show. */
export function isClientPickableAddOn(addOn: { isActive: boolean | number | null; priceMode: string | null; priceAud: string | number | null }): boolean {
  if (!Number(addOn.isActive)) return false;
  if (addOn.priceMode && addOn.priceMode !== "fixed") return false;
  return addOn.priceAud !== null && addOn.priceAud !== "" && Number.isFinite(Number(addOn.priceAud));
}
