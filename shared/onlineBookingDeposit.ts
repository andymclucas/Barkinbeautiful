/**
 * The online-booking deposit and the 72-hour notice (ticket 0201).
 *
 * Andy, 02/01/2027: "Add in a $50 deposit required for new online bookings
 * if the service is $100 or more. This will then be taken off the total
 * bill once the service is complete. If the price of the service is less
 * than $100, no deposit required, but either cannot be cancelled within 72
 * hours. This must be stated when users are booking online."
 *
 * His choices the same day:
 *   - The client saves a card when booking; the $50 is charged only when
 *     the salon APPROVES the request, so a declined request costs nothing.
 *   - Cancelled 72 hours or more ahead, the deposit is refunded. Inside 72
 *     hours it is kept.
 *   - "Cannot be cancelled within 72 hours" means the late-cancellation
 *     fee applies inside 72 hours for an online booking, the way it
 *     applies inside 24 hours to every other booking.
 *   - When the page can only show a price range, the TOP of the range
 *     decides whether the deposit applies.
 *
 * The deposit is one payment row against the booking (appointment_payments,
 * note ONLINE_DEPOSIT_NOTE), so the bill at pickup already shows it paid
 * and asks only for the rest. Pure, so every rule here is tested without a
 * database or Stripe.
 */

export const ONLINE_DEPOSIT_DOLLARS = 50;
export const ONLINE_DEPOSIT_THRESHOLD_DOLLARS = 100;
export const ONLINE_NOTICE_HOURS = 72;
export const ONLINE_NOTICE_MS = ONLINE_NOTICE_HOURS * 60 * 60 * 1000;

/** The note on the deposit's payment row, which is how a deposit is recognised later. */
export const ONLINE_DEPOSIT_NOTE = "Online booking deposit";

/**
 * Online bookings made from this moment carry the 72-hour terms. Earlier
 * ones were booked under the 24-hour terms and keep them: nobody told those
 * clients about 72 hours. Set to when this change goes live.
 */
export const ONLINE_TERMS_FROM = new Date("2027-01-02T00:00:00+10:00");

type Money = string | number | null | undefined;

function dollars(value: Money): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/**
 * The figure that decides the deposit for one dog: its price when known,
 * otherwise the top of the range the page showed, otherwise nothing.
 */
export function depositBasis(input: { price?: Money; rangeHigh?: Money }): number {
  return dollars(input.price) ?? dollars(input.rangeHigh) ?? 0;
}

/**
 * Does this booking need the $50 deposit? One deposit per booking, decided
 * on the booking's total, so two dogs booked together at $60 each need one
 * deposit, not two. A member's groom carries no price and adds nothing.
 */
export function depositRequired(dogs: ReadonlyArray<{ price?: Money; rangeHigh?: Money }>): boolean {
  const total = dogs.reduce((sum, d) => sum + Math.max(0, depositBasis(d)), 0);
  return total >= ONLINE_DEPOSIT_THRESHOLD_DOLLARS;
}

/** Was this booking made online under the 72-hour terms? */
export function hasOnlineTerms(input: { bookedOnline?: boolean | number | null; createdAt?: Date | string | number | null }): boolean {
  if (!input.bookedOnline) return false;
  if (input.createdAt === null || input.createdAt === undefined) return false;
  const created = new Date(input.createdAt).getTime();
  return Number.isFinite(created) && created >= ONLINE_TERMS_FROM.getTime();
}

/** How much notice a booking needs to be cancelled without the fee. */
export function cancellationNoticeMs(input: { bookedOnline?: boolean | number | null; createdAt?: Date | string | number | null }): number {
  return hasOnlineTerms(input) ? ONLINE_NOTICE_MS : 24 * 60 * 60 * 1000;
}

/** Hours of notice, for the words on screen. */
export function cancellationNoticeHours(input: { bookedOnline?: boolean | number | null; createdAt?: Date | string | number | null }): number {
  return Math.round(cancellationNoticeMs(input) / (60 * 60 * 1000));
}

/** Cancelled now, for a booking starting then: is the deposit given back? */
export function depositRefundable(input: { scheduledStart: Date | string | number; now?: Date | number }): boolean {
  const start = new Date(input.scheduledStart).getTime();
  const now = typeof input.now === "number" ? input.now : (input.now ?? new Date()).getTime();
  return Number.isFinite(start) && start - now >= ONLINE_NOTICE_MS;
}

/** Is this payment row an online-booking deposit? */
export function isDepositPayment(row: { note?: string | null }): boolean {
  return (row.note ?? "").startsWith(ONLINE_DEPOSIT_NOTE);
}

/**
 * The deposit still held on a booking: deposit rows less any refund rows
 * written against them. Never negative.
 *
 * A refund made in Stripe comes back through the charge.refunded webhook
 * as a negative row noted "Refunded in Stripe", not as a deposit row. So
 * a negative row counts against the deposit when it carries the deposit's
 * payment intent, in its reference or named in its note.
 */
export function depositHeld(rows: ReadonlyArray<{ amount: Money; note?: string | null; reference?: string | null }>): number {
  const intents = rows
    .filter((r) => isDepositPayment(r) && (dollars(r.amount) ?? 0) > 0 && r.reference)
    .map((r) => r.reference as string);
  const againstDeposit = (r: { amount: Money; note?: string | null; reference?: string | null }) =>
    isDepositPayment(r)
    || ((dollars(r.amount) ?? 0) < 0 && intents.some((pi) => r.reference === pi || (r.note ?? "").includes(pi)));
  const held = rows.filter(againstDeposit).reduce((sum, r) => sum + (dollars(r.amount) ?? 0), 0);
  return Math.max(0, Math.round(held * 100) / 100);
}

/**
 * The words on the booking page, before the client sends the request.
 * Both cases state the 72 hours; the deposit case also states the $50,
 * when it is charged, that it comes off the bill, and when it is refunded.
 */
export function onlineBookingTerms(input: { depositRequired: boolean }): { heading: string; lines: string[] } {
  const notice = `Bookings cannot be cancelled within ${ONLINE_NOTICE_HOURS} hours of the appointment. Cancelling with less than ${ONLINE_NOTICE_HOURS} hours' notice, or not arriving, means the full appointment fee applies.`;
  if (!input.depositRequired) {
    return { heading: "Cancellation policy", lines: ["No deposit is needed for this booking.", notice] };
  }
  return {
    heading: `A $${ONLINE_DEPOSIT_DOLLARS} deposit is required`,
    lines: [
      `Services of $${ONLINE_DEPOSIT_THRESHOLD_DOLLARS} or more need a $${ONLINE_DEPOSIT_DOLLARS} deposit. You'll save a card securely with Stripe after sending this request. Nothing is charged until the salon confirms your booking.`,
      `The $${ONLINE_DEPOSIT_DOLLARS} comes off your total bill when you collect your dog.`,
      notice,
      `Cancel ${ONLINE_NOTICE_HOURS} hours or more ahead and your deposit is refunded. Inside ${ONLINE_NOTICE_HOURS} hours it is kept.`,
    ],
  };
}

/**
 * The late-cancellation fee once a kept deposit is counted towards it
 * (ticket 0201): the fee asks only for the rest. Null when nothing is left.
 */
export function lateCancellationFeeLessDeposit(fee: string | null, deposit: number): string | null {
  if (!fee) return null;
  const rest = Math.round((Number(fee) - Math.max(0, deposit)) * 100) / 100;
  return rest > 0 ? rest.toFixed(2) : null;
}
