/**
 * Throttle for the public online-booking form (onlineBooking.createGuest).
 *
 * It needs no login, creates a client, a dog and a pending booking, and
 * emails whatever address it is given from the salon's own sending domain.
 * Unthrottled, a script could flood the booking queue with fake requests
 * and use the salon to email-bomb a stranger — which also wrecks the
 * domain's reputation, so real confirmation emails start landing in spam.
 *
 * The limits sit well above anything a real family does. Each dog is its
 * own booking ("Book another visit"), so a household booking four dogs
 * makes four calls from one email, one phone and one address:
 *
 * - 6 an hour per email, and per phone: the stranger being bombed.
 * - 10 an hour per sender address: one script.
 * - 40 an hour per salon: a distributed flood. Barkin' Beautiful takes a
 *   handful of online bookings a day.
 *
 * Counted only once a request has passed validation and found a free slot,
 * so a real person clicking through taken times is not charged for it.
 * In memory, per process, like the sign-in throttles.
 */
import { SlidingWindowLimiter, type Clock } from "./signInThrottle";

const ONE_HOUR = 60 * 60 * 1000;

export const GUEST_BOOKING_REFUSED_MESSAGE =
  "We've received a lot of booking requests from you in a short time. Please try again in an hour, or call the salon and we'll book you in.";

export function createGuestBookingThrottle(now: Clock = Date.now) {
  const byEmail = new SlidingWindowLimiter(6, ONE_HOUR, now);
  const byPhone = new SlidingWindowLimiter(6, ONE_HOUR, now);
  const byIp = new SlidingWindowLimiter(10, ONE_HOUR, now);
  const bySalon = new SlidingWindowLimiter(40, ONE_HOUR, now);
  /** Digits only, so "0412 345 678" and "+61412345678"'s tail cannot dodge it. */
  const phoneKey = (phone: string) => phone.replace(/\D/g, "").slice(-9);
  return {
    /** Records the attempt and answers whether it may go ahead. */
    take(input: { tenantId: number; ip: string; email: string; phone: string }): boolean {
      const email = input.email.trim().toLowerCase();
      const phone = phoneKey(input.phone);
      const salon = String(input.tenantId);
      const ok = byEmail.allowed(email) && byPhone.allowed(phone) && byIp.allowed(input.ip) && bySalon.allowed(salon);
      if (!ok) return false;
      byEmail.record(email);
      byPhone.record(phone);
      byIp.record(input.ip);
      bySalon.record(salon);
      return true;
    },
  };
}

export const guestBookingThrottle = createGuestBookingThrottle();
