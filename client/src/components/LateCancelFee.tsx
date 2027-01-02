import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { isLateCancellation } from "@shared/lateCancellation";
import { cancellationNoticeHours } from "@shared/onlineBookingDeposit";

/**
 * The late-cancellation fee on the staff screens (ticket 0109, Andy
 * 30/11/2026: "Staff tick, then bill"). The server does the charging
 * (server/routers/cancellationFees.ts); these are the two ways in.
 */

/** Charge the fee for a booking that has just been cancelled, with a toast either way. */
export function useLateCancelFee() {
  const utils = trpc.useUtils();
  const charge = trpc.cancellationFees.charge.useMutation({
    onSuccess: (r) => {
      if (r.charged) toast.success(r.message);
      else toast.message(r.message, { duration: 12000 });
      void utils.cancellationFees.status.invalidate();
    },
    onError: (e) => toast.error(`Late-cancellation fee not charged: ${e.message}`),
  });
  return { charge: (appointmentId: number) => charge.mutate({ appointmentId }), pending: charge.isPending };
}

/**
 * The tick in a cancel dialog. Shown only inside 24 hours; ticked by
 * default there, and unticked by staff for a genuine emergency.
 */
export function LateFeeOption({ scheduledStart, checked, onChange, bookedOnline, createdAt }: {
  scheduledStart: Date | string | null | undefined;
  checked: boolean;
  onChange: (on: boolean) => void;
  /** Ticket 0201: an online booking under the 72-hour terms is late inside 72 hours. */
  bookedOnline?: boolean | number | null;
  createdAt?: Date | string | null;
}) {
  if (!scheduledStart || !isLateCancellation({ scheduledStart, bookedOnline, createdAt })) return null;
  return (
    <label className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-sm dark:border-amber-800 dark:bg-amber-950/40">
      <input type="checkbox" className="mt-0.5 h-4 w-4" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <span className="font-medium">Charge the late-cancellation fee</span>
        <span className="block text-xs text-muted-foreground">Less than {cancellationNoticeHours({ bookedOnline, createdAt })} hours&rsquo; notice, so the full booked price applies under the service agreement. Charged to their saved card, or invoiced to their portal. Untick for a genuine emergency.</span>
      </span>
    </label>
  );
}

/**
 * On a booking that is already cancelled or a no-show: charge the fee, or
 * say it was charged. Covers portal cancellations and no-shows marked on
 * the board, which have no dialog of their own.
 */
export function LateFeePanel({ appointmentId }: { appointmentId: number }) {
  const status = trpc.cancellationFees.status.useQuery({ appointmentId });
  const { charge, pending } = useLateCancelFee();
  const s = status.data;
  if (!s) return null;
  const existing = s.existing.length > 0 && (
    <p className="rounded-lg bg-muted/60 p-2 text-xs">
      {s.existing.map((e) => `Late-cancellation fee ${e.invoiceNumber}: $${Number(e.total).toFixed(2)}, ${e.status === "paid" ? "paid" : "waiting for the client to pay"}`).join(". ")}.
    </p>
  );
  if (s.retryable) {
    return (
      <div className="space-y-2">
        {existing}
        <Button size="sm" variant="outline" disabled={pending} onClick={() => { if (confirm("Try the open late-cancellation fee on their saved card again?")) charge(appointmentId); }}>
          {pending ? "Charging..." : "Try the saved card again"}
        </Button>
      </div>
    );
  }
  if (!s.fee) return existing || null;
  return (
    <div className="space-y-2">
      {existing}
      <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2 text-sm dark:border-amber-800 dark:bg-amber-950/40">
        <span className="text-xs">Cancelled late or a no-show? The full ${Number(s.fee).toFixed(2)} can be charged{s.hasCard ? " to their saved card" : " as an invoice in their portal"}.</span>
        <Button size="sm" variant="outline" disabled={pending}
          onClick={() => { if (confirm(`Charge the $${Number(s.fee).toFixed(2)} late-cancellation fee?`)) charge(appointmentId); }}>
          {pending ? "Charging..." : "Charge fee"}
        </Button>
      </div>
    </div>
  );
}
