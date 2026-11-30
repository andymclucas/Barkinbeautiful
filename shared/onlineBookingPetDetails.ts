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

import { bandForWeight, type DogSizeBand } from "./dogSizeBand";
import { petWeightUpdate } from "./petWeight";

/** Breeds that mean "nobody recorded one": blank, or MoeGo's placeholder. */
export function isUnknownBreed(breed: string | null | undefined): boolean {
  const b = (breed ?? "").trim().toLowerCase();
  return b === "" || b === "unknown" || b === "unknown dog";
}

function hasWeight(weight: string | number | null | undefined): boolean {
  const n = Number(weight);
  return weight !== null && weight !== undefined && Number.isFinite(n) && n > 0;
}

export type OnlineBookingPetFill = {
  breed?: string;
  weightKg?: string;
  weight?: string;
  sizeBand?: DogSizeBand;
  sizeBandSource?: "weighed";
  dateOfBirth?: Date;
};

/**
 * The weight columns for a dog an online booking creates: both weight
 * columns AND the size band the weight falls in (ticket 0112, Lauren,
 * 01/12/2026). Online bookings used to save the weight and no band, and
 * re-pricing a booking needs the band, so changing such a dog's service
 * in the edit dialog left the old price. Same rule as staff entry
 * (petWeightUpdate).
 */
export function onlineBookingNewPetWeight(weightKg: number | null | undefined): {
  weightKg: string | null;
  weight: string | null;
  sizeBand?: DogSizeBand;
  sizeBandSource?: "weighed";
} {
  if (!hasWeight(weightKg)) return { weightKg: null, weight: null };
  const update = petWeightUpdate(Number(weightKg));
  return update.sizeBand
    ? { weightKg: update.weightKg, weight: update.weight, sizeBand: update.sizeBand as DogSizeBand, sizeBandSource: "weighed" }
    : { weightKg: update.weightKg, weight: update.weight };
}

export function onlineBookingPetFill(
  existing: { breed: string | null | undefined; weightKg: string | number | null | undefined; sizeBand?: string | null; dateOfBirth?: Date | null },
  typed: { breed: string | null | undefined; weightKg: number | null | undefined; dateOfBirth?: Date | null },
): OnlineBookingPetFill {
  const fill: OnlineBookingPetFill = {};
  const breed = (typed.breed ?? "").trim();
  if (isUnknownBreed(existing.breed) && !isUnknownBreed(breed)) fill.breed = breed;
  if (!hasWeight(existing.weightKg) && hasWeight(typed.weightKg)) {
    fill.weightKg = String(typed.weightKg);
    fill.weight = String(typed.weightKg);
    // A dog with no size on file takes the band its new weight falls in
    // (ticket 0112). A band the salon already set is never touched.
    const band = existing.sizeBand ? null : bandForWeight(typed.weightKg);
    if (band) {
      fill.sizeBand = band;
      fill.sizeBandSource = "weighed";
    }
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
