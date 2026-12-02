import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";

/**
 * "This dog is on a membership" on a booking that is not yet a membership
 * groom (ticket 0124). Lauren, 02/12/2026: a member's MoeGo booking read
 * $176, and setting it to $0 by hand also wiped the $35 teeth brushing.
 * One press here makes the groom $0 on the plan and keeps the extras on
 * the bill. See shared/bookingMembershipLink.ts.
 */
export function MembershipGroomLinkBox({
  petName,
  membershipName,
  pending,
  onLink,
}: {
  petName: string;
  membershipName: string | null;
  pending: boolean;
  onLink: () => void;
}) {
  return (
    <div
      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-100 sm:col-span-2"
      data-testid="membership-groom-link"
    >
      <p className="min-w-0 text-xs">
        <span className="font-semibold">{petName} is on a membership</span>
        {membershipName ? ` (${membershipName})` : ""}, but this booking is charged as a normal groom.
        {" "}Marking it makes the groom $0. Extras stay on the bill.
      </p>
      <Button type="button" size="sm" className="h-8 shrink-0 text-xs" disabled={pending} onClick={onLink}>
        {pending ? "Saving…" : "Mark as membership groom"}
      </Button>
    </div>
  );
}

/** Asks for the plan and shows the box only when there is one to link. */
export function MembershipGroomLink({
  appointmentId,
  petName,
  onChanged,
}: {
  appointmentId: number;
  petName: string;
  onChanged: () => void;
}) {
  const utils = trpc.useUtils();
  const cover = trpc.bookingMembership.coverFor.useQuery({ appointmentId });
  const mark = trpc.bookingMembership.markAsMembershipGroom.useMutation({
    onSuccess: () => {
      toast.success(`${petName}'s groom is now on the membership`);
      void utils.bookingMembership.coverFor.invalidate({ appointmentId });
      void utils.payments.forBooking.invalidate();
      onChanged();
    },
    onError: (error) => toast.error(error.message),
  });

  const membership = cover.data?.membership;
  if (!membership) return null;
  return (
    <MembershipGroomLinkBox
      petName={petName}
      membershipName={membership.name}
      pending={mark.isPending}
      onLink={() => mark.mutate({ appointmentId })}
    />
  );
}
