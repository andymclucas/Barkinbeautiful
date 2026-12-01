/**
 * Whether the client portal may show this dog's photo to this client
 * (ticket 0120). Only a dog of theirs, in their salon, that is not archived.
 * Anything else is answered as "no photo", never "not yours", so the route
 * cannot be used to learn which dog ids exist.
 */
export function portalMayShowPetPhoto(
  pet: { clientId: number; tenantId: number; status: string | null } | null | undefined,
  client: { clientId: number; tenantId: number },
): boolean {
  if (!pet) return false;
  if (pet.clientId !== client.clientId || pet.tenantId !== client.tenantId) return false;
  return pet.status !== "archived";
}
