/**
 * Which staff photos may load without a login (ticket 0107, Lauren,
 * 29/11/2026: her photo showed as a broken image on the online booking
 * page, because /api/staff-photo answered every visitor who was not
 * signed in with 401).
 *
 * Only a photo a groomer has chosen as their online booking photo, while
 * they are active and bookable online, is public. Every other staff photo
 * stays behind the login: it is a photograph of an employee.
 */

/** The URL the upload route hands back for a key, as stored on staff. */
export function staffPhotoUrl(key: string): string {
  return `/api/staff-photo?key=${encodeURIComponent(key)}`;
}

/** The stored forms of the online profile photo URL that point at this key. */
export function staffPhotoUrlVariants(key: string): string[] {
  return Array.from(new Set([staffPhotoUrl(key), `/api/staff-photo?key=${key}`]));
}

export function isPublicStaffPhoto(groomer: { isActive: boolean | null; onlineBookable: boolean | null } | null | undefined): boolean {
  return !!groomer && groomer.isActive === true && groomer.onlineBookable === true;
}
