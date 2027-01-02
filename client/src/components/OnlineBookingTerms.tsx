import { ShieldCheck } from "lucide-react";
import { onlineBookingTerms } from "@shared/onlineBookingDeposit";

/**
 * The deposit and cancellation terms on the booking page (ticket 0201,
 * Andy 02/01/2027: "This must be stated when users are booking online").
 * The words are shared/onlineBookingDeposit.ts's, so the page and the
 * tests read the same sentences.
 */
export function OnlineBookingTerms({ depositRequired, className = "" }: { depositRequired: boolean; className?: string }) {
  const terms = onlineBookingTerms({ depositRequired });
  return (
    <div
      role="note"
      aria-label={terms.heading}
      className={`rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100 ${className}`}
    >
      <div className="flex items-center gap-2 font-semibold">
        <ShieldCheck className="h-4 w-4 shrink-0" />
        <span>{terms.heading}</span>
      </div>
      <ul className="mt-2 list-disc space-y-1 pl-5 leading-6">
        {terms.lines.map((line) => <li key={line}>{line}</li>)}
      </ul>
    </div>
  );
}

/** What the success screen says about the deposit, or null when none is due. */
export function depositOutcomeText(input: {
  required: boolean; cardOnFile: boolean; returned: "saved" | "skipped" | null;
}): string | null {
  if (input.returned === "saved") return "Thank you, your card is saved. The $50 deposit is charged when the salon confirms your booking, and comes off your bill when you collect your dog.";
  if (input.returned === "skipped") return "Your request has been received, but no card was saved for the $50 deposit. The salon will be in touch before confirming your booking.";
  if (!input.required) return null;
  if (input.cardOnFile) return "The $50 deposit will be charged to the card you have saved with us when the salon confirms your booking, and comes off your bill when you collect your dog.";
  return "The salon will be in touch about the $50 deposit before confirming your booking.";
}
