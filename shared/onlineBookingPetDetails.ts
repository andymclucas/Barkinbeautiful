/**
 * What an online booking may write onto a dog that is already on file.
 *
 * A guest booking reuses the dog when the client and name match, and
 * until 29/11/2026 it threw away the breed and weight typed on the form.
 * A dog imported from MoeGo as "Unknown Dog" with no weight then showed
 * on Booking requests with no breed, although the client had given one
 * (ticket 0103, Lauren, 28/11/2026).
 *
 * Only blanks are filled. A breed or weight the salon already recorded
 * is never overwritten, because anyone who knows a client's phone number
 * can make an online booking for that client's dog.
 */

/** Breeds that mean "nobody recorded one": blank, or MoeGo's placeholder. */
export function isUnknownBreed(breed: string | null | undefined): boolean {
  const b = (breed ?? "").trim().toLowerCase();
  return b === "" || b === "unknown" || b === "unknown dog";
}

function hasWeight(weight: string | number | null | undefined): boolean {
  const n = Number(weight);
  return weight !== null && weight !== undefined && Number.isFinite(n) && n > 0;
}

export type OnlineBookingPetFill = { breed?: string; weightKg?: string; weight?: string; dateOfBirth?: Date };

export function onlineBookingPetFill(
  existing: { breed: string | null | undefined; weightKg: string | number | null | undefined; dateOfBirth?: Date | null },
  typed: { breed: string | null | undefined; weightKg: number | null | undefined; dateOfBirth?: Date | null },
): OnlineBookingPetFill {
  const fill: OnlineBookingPetFill = {};
  const breed = (typed.breed ?? "").trim();
  if (isUnknownBreed(existing.breed) && !isUnknownBreed(breed)) fill.breed = breed;
  if (!hasWeight(existing.weightKg) && hasWeight(typed.weightKg)) {
    fill.weightKg = String(typed.weightKg);
    fill.weight = String(typed.weightKg);
  }
  if (!existing.dateOfBirth && typed.dateOfBirth) fill.dateOfBirth = typed.dateOfBirth;
  return fill;
}

/**
 * What an online booking may write onto a client already on file
 * (ticket 0104, Lauren, 28/11/2026: online bookings were leaving the
 * client card mostly empty).
 *
 * Only a blank address is filled. The email is deliberately never
 * written onto an existing client: booking emails go to it, and a
 * stranger who knows the client's phone number could otherwise point
 * them at their own inbox.
 */
export function onlineBookingClientFill(
  existing: { address: string | null | undefined },
  typed: { address: string | null | undefined },
): { address?: string } {
  const address = (typed.address ?? "").trim();
  return !(existing.address ?? "").trim() && address ? { address } : {};
}
