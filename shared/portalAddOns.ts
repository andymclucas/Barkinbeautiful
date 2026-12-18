/**
 * The extras on each portal booking (fix desk 0185, Lauren 18/12/2026:
 * "this customer tried adding ultra teeth clean through the portal for
 * Jan and it wouldnt add it").
 *
 * It had been added. clientPortal.addExtras writes appointment_add_ons,
 * the same table the salon's booking reads, but the portal's bookings
 * list never read it back, so the client saw a toast and then the same
 * card as before. These are the lines the card now shows.
 */
export type PortalAddOn = { name: string; quantity: number };

export function groupPortalAddOns(
  rows: readonly { appointmentId: number; name: string; quantity: number | null }[],
): Map<number, PortalAddOn[]> {
  const byAppointment = new Map<number, PortalAddOn[]>();
  for (const row of rows) {
    const name = row.name.trim();
    if (!name) continue;
    const list = byAppointment.get(row.appointmentId) ?? [];
    list.push({ name, quantity: Math.max(1, row.quantity ?? 1) });
    byAppointment.set(row.appointmentId, list);
  }
  return byAppointment;
}

/** "Teeth Clean, Nail Polish ×2" — what the card says under the service. */
export function portalAddOnsLabel(addOns: readonly PortalAddOn[] | undefined): string {
  return (addOns ?? []).map((a) => (a.quantity > 1 ? `${a.name} ×${a.quantity}` : a.name)).join(", ");
}
