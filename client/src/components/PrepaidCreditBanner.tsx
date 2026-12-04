import { AlertTriangle, Wallet } from "lucide-react";
import {
  prepaidCreditBanner,
  prepaidCreditShortLabel,
  type PrepaidCreditPosition,
} from "@shared/prepaidMembership";

/**
 * The prepaid credit flag (Andy, 04/12/2026): a prepaid client whose store
 * credit is under one groom cycle, or used up, so Lauren rings them to
 * decide how they want to carry on. Nothing renders while there is enough.
 *
 * Plain props, no tRPC, so it can be rendered in a test; the pages fetch
 * `prepaidCredit.status` and hand the position in. The wording comes from
 * shared/prepaidMembership.ts, so the banner, the booking line, the
 * Memberships badge and the push all say the same thing.
 */
export function PrepaidCreditBanner({ position }: { position: PrepaidCreditPosition | null | undefined }) {
  const text = prepaidCreditBanner(position);
  if (!position || !text) return null;
  const usedUp = position.state === "used_up";
  return (
    <div
      role="alert"
      className={`flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm font-medium ${
        usedUp
          ? "border-red-300 bg-red-50 text-red-900 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-200"
          : "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200"
      }`}
    >
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
      <div>
        <p>{text}</p>
        <p className="mt-0.5 text-xs font-normal opacity-80">
          Contact the client to decide how they want to carry on: top up the credit, or move to weekly billing.
        </p>
      </div>
    </div>
  );
}

/** The one-line version, for an open booking and the Memberships list. */
export function PrepaidCreditBadge({ position }: { position: PrepaidCreditPosition | null | undefined }) {
  const text = prepaidCreditShortLabel(position);
  if (!position || !text) return null;
  const usedUp = position.state === "used_up";
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
        usedUp
          ? "border-red-300 bg-red-50 text-red-800 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300"
          : "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-300"
      }`}
      title={prepaidCreditBanner(position) ?? undefined}
    >
      <Wallet className="h-3 w-3" />
      {text}
    </span>
  );
}
