/**
 * Telling the client their online booking request was approved (ticket
 * 0101, Andy, 30/11/2026: "Text and email").
 *
 * Called only by bookingRequests.approve, and only for the rows its
 * conditional update moved from pending to confirmed, so a double tap or
 * a second staff member approving the same request sends nothing more.
 *
 * The text is the ordinary booking confirmation (server/bookingConfirmation.ts)
 * with its usual guards: the automated-SMS switch and allow-list, STOP and
 * the client's Preferences, quiet hours, the MoeGo-import refusal, and the
 * confirmation_sms_sent_at claim. The email has no quiet hours; it goes to
 * the client's address on file. Neither may fail the approval.
 */
import { and, eq, inArray } from "drizzle-orm";
import { appointments, clients, pets, tenants } from "../drizzle/schema";
import { sendBookingConfirmation, type ConfirmationOutcome } from "./bookingConfirmation";
import { sendEmail } from "./email";
import { buildBookingApprovedEmailBody, buildBookingApprovedEmailSubject } from "../shared/onlineBookingConfirmation";
import { onlineBookingServiceLabel } from "../shared/onlineBookingWeightEligibility";

const SALON_TZ = "Australia/Brisbane";

function asHtml(text: string): string {
  const escaped = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return `<pre style="font:14px/1.5 -apple-system,Segoe UI,Roboto,sans-serif;white-space:pre-wrap">${escaped}</pre>`;
}

export type ApprovalNotice = { text: ConfirmationOutcome; emailed: boolean; emailSkipped?: string };

export async function notifyBookingApproved(db: any, tenantId: number, ids: readonly number[]): Promise<ApprovalNotice> {
  const text = await sendBookingConfirmation(db, ids, { approvedRequest: true });
  let emailed = false;
  let emailSkipped: string | undefined;
  try {
    const rows = await db.select({
      scheduledStart: appointments.scheduledStart,
      serviceType: appointments.serviceType,
      price: appointments.price,
      clientFirstName: clients.firstName,
      clientEmail: clients.email,
      petName: pets.name,
      salonName: tenants.name,
      salonPhone: tenants.phone,
    })
      .from(appointments)
      .innerJoin(clients, eq(clients.id, appointments.clientId))
      .leftJoin(pets, eq(pets.id, appointments.petId))
      .leftJoin(tenants, eq(tenants.id, appointments.tenantId))
      .where(and(inArray(appointments.id, [...ids]), eq(appointments.tenantId, tenantId)));
    const first = rows[0];
    const to = String(first?.clientEmail ?? "").trim();
    if (!first) emailSkipped = "booking not found";
    else if (!to) emailSkipped = "no email address";
    else {
      const when = new Date(first.scheduledStart);
      const total = rows.reduce((sum: number, r: any) => sum + (Number(r.price) > 0 ? Number(r.price) : 0), 0);
      const copy = {
        clientFirstName: first.clientFirstName ?? "",
        petNames: rows.map((r: any) => r.petName).filter(Boolean),
        date: when.toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long", timeZone: SALON_TZ }),
        time: when.toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: SALON_TZ }),
        serviceLabel: onlineBookingServiceLabel(first.serviceType ?? ""),
        estimatePrice: total > 0 ? total.toFixed(2) : null,
        salonName: first.salonName ?? undefined,
        salonPhone: first.salonPhone ?? null,
      };
      emailed = await sendEmail({ to, subject: buildBookingApprovedEmailSubject(copy), html: asHtml(buildBookingApprovedEmailBody(copy)), fromName: copy.salonName });
      if (!emailed) emailSkipped = "email could not be sent";
    }
  } catch (err) {
    console.error("[booking-approval] email failed", ids, err);
    emailSkipped = "email failed";
  }
  return { text, emailed, emailSkipped };
}
