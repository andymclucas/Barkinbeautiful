/**
 * What the client is told after booking online, in all three places.
 *
 * Three channels carry the same facts — the page, an email and a text —
 * and the price disclaimer has to be identical in each. Andy's
 * requirement on 21/10/2026 was that the estimate never appears without
 * it; three separate copies of a sentence is how that promise rots, so
 * there is one module and the channels differ only in length.
 *
 * The other thing these must get right: **an online booking is not
 * confirmed.** It lands at `status: "pending"` and a staff member
 * confirms it. `buildAppointmentConfirmationSms` already exists and says
 * "is confirmed" — sending that here would tell a stranger their slot is
 * held when it is not, and the salon would be honouring bookings it
 * never agreed to. Hence separate builders rather than reusing it.
 */

import { ESTIMATE_DISCLAIMER, ESTIMATE_DISCLAIMER_SHORT } from "./onlineBookingPrice";
import { UNNAMED_SALON } from "./salonBrand";

export type OnlineBookingConfirmationInput = {
  clientFirstName: string;
  petName: string;
  /** "Tuesday 28 October", already formatted in Brisbane time. */
  date: string;
  /** "9:30am", already formatted in Brisbane time. */
  time: string;
  serviceLabel: string;
  /** The estimate as dollars, e.g. "95.00". Null when the catalogue had no row. */
  estimatePrice: string | null;
  salonName?: string;
  salonPhone?: string | null;
};

const DEFAULT_SALON = UNNAMED_SALON;

/** "$95.00", or null when there is nothing honest to show. */
export function formatEstimate(price: string | null | undefined): string | null {
  if (price === null || price === undefined || price === "") return null;
  const n = Number(price);
  if (!Number.isFinite(n) || n <= 0) return null;
  return `$${n.toFixed(2)}`;
}

/**
 * The text message.
 *
 * Deliberately short — Twilio bills per 160 characters and this goes to
 * every online booking. It still carries the short disclaimer, because
 * a figure with no caveat is a quote.
 */
export function buildOnlineBookingRequestSms(input: OnlineBookingConfirmationInput): string {
  const salon = (input.salonName?.trim() || DEFAULT_SALON);
  const estimate = formatEstimate(input.estimatePrice);
  return [
    `Hi ${input.clientFirstName}, thanks for booking ${input.petName} in at ${salon}.`,
    `We have you down for ${input.date} at ${input.time} (${input.serviceLabel}).`,
    // "We'll confirm", not "confirmed". Nothing is held yet.
    "We'll be in touch to confirm.",
    estimate ? `Estimate ${estimate}. ${ESTIMATE_DISCLAIMER_SHORT}` : null,
  ].filter(Boolean).join(" ");
}

/** The subject line. Says "request", for the same reason the SMS does. */
export function buildOnlineBookingRequestEmailSubject(input: OnlineBookingConfirmationInput): string {
  return `We've got your booking request for ${input.petName}`;
}

/**
 * The email body, as plain text.
 *
 * Plain text rather than HTML: this is a short factual receipt, and the
 * one piece of styling that would matter — making the disclaimer hard to
 * miss — is better served by putting it on its own line than by a
 * stylesheet some clients will strip.
 */
export function buildOnlineBookingRequestEmailBody(input: OnlineBookingConfirmationInput): string {
  const salon = (input.salonName?.trim() || DEFAULT_SALON);
  const estimate = formatEstimate(input.estimatePrice);
  const lines = [
    `Hi ${input.clientFirstName},`,
    "",
    `Thanks for booking ${input.petName} in with ${salon}. Here's what we have:`,
    "",
    `  Dog:      ${input.petName}`,
    `  Service:  ${input.serviceLabel}`,
    `  When:     ${input.date} at ${input.time}`,
  ];
  if (estimate) lines.push(`  Estimate: ${estimate}`);
  lines.push(
    "",
    // The honest status, stated before anything else they might act on.
    "This is a request, not a confirmed booking yet — we'll check it against",
    "the diary and come back to you to confirm.",
  );
  if (estimate) {
    lines.push("", ESTIMATE_DISCLAIMER);
  }
  if (input.salonPhone) {
    lines.push("", `If anything above is wrong, call us on ${input.salonPhone}.`);
  }
  lines.push("", `— ${salon}`);
  return lines.join("\n");
}

export type BookingApprovedEmailInput = {
  clientFirstName: string;
  /** One line per dog, in booking order. */
  dogs: Array<{ name: string; serviceLabel: string; price: string | null }>;
  /** "Tuesday 28 October", already formatted in the salon's time zone. */
  date: string;
  /** "9:30am", already formatted in the salon's time zone. */
  time: string;
  salonName?: string;
  salonPhone?: string | null;
};

function petList(names: string[]): string {
  const n = names.map((x) => x.trim()).filter(Boolean);
  if (n.length === 0) return "your dog";
  if (n.length === 1) return n[0];
  return `${n.slice(0, -1).join(", ")} and ${n[n.length - 1]}`;
}

/**
 * The email sent when staff approve an online booking request (ticket
 * 0101, Andy, 30/11/2026: "Text and email"). The request email promised
 * "we'll come back to you to confirm"; this is that message.
 *
 * Each dog gets its own line with its own service and estimate. A total
 * is shown only when every dog has a price: summing the priced ones
 * would read as the household's price with an unpriced dog missing.
 */
export function buildBookingApprovedEmailSubject(input: BookingApprovedEmailInput): string {
  return `${petList(input.dogs.map((d) => d.name))}'s booking is confirmed`;
}

export function buildBookingApprovedEmailBody(input: BookingApprovedEmailInput): string {
  const salon = input.salonName?.trim() || DEFAULT_SALON;
  const names = input.dogs.map((d) => d.name);
  const lines = [
    `Hi ${input.clientFirstName?.trim() || "there"},`,
    "",
    `Good news: ${petList(names)}'s booking with ${salon} is confirmed for ${input.date} at ${input.time}.`,
    "",
  ];
  let anyPrice = false;
  for (const d of input.dogs) {
    const est = formatEstimate(d.price);
    if (est) anyPrice = true;
    lines.push(`  ${d.name.trim() || "Your dog"}: ${d.serviceLabel}${est ? `, estimate ${est}` : ""}`);
  }
  const prices = input.dogs.map((d) => formatEstimate(d.price) ? Number(d.price) : null);
  if (input.dogs.length > 1 && prices.every((p) => p !== null)) {
    lines.push(`  Total estimate: ${formatEstimate((prices as number[]).reduce((a, b) => a + b, 0).toFixed(2))}`);
  }
  if (anyPrice) lines.push("", ESTIMATE_DISCLAIMER);
  if (input.salonPhone) lines.push("", `If you need to change anything, call us on ${input.salonPhone}.`);
  lines.push("", "See you then,", salon);
  return lines.join("\n");
}
