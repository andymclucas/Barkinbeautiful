import { CalendarClock, Mail, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NEXT_AVAILABLE_SEARCH_LABEL } from "@shared/portalNextAvailable";

/**
 * What the public booking page shows when Find next available finds
 * nothing in the window it searches (ticket 0147; 90 days since 0195).
 *
 * Lauren, 05/12/2026: "its saying we are booked out 8 weeks in advance.
 * can we have a add to wait list or contact the salon." Andy, 06/12/2026:
 * "Join the waitlist too". It replaces a toast that vanished after a few
 * seconds and left the client with nowhere to go.
 *
 * The waitlist button only appears while the salon's waitlist takes
 * sign-ups; its page has its own switch and would otherwise refuse them.
 */
export function NoFreeTimesPanel({
  withGroomer,
  phone,
  email,
  waitlistOpen,
}: {
  /** The search was for one chosen groomer rather than all of them. */
  withGroomer: boolean;
  phone: string | null;
  email: string | null;
  waitlistOpen: boolean;
}) {
  return (
    <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100" role="status" data-testid="no-free-times">
      <div className="flex items-center gap-2 font-semibold">
        <CalendarClock className="h-4 w-4" />
        {withGroomer ? `No free times with this groomer in the next ${NEXT_AVAILABLE_SEARCH_LABEL}` : `No free times in the next ${NEXT_AVAILABLE_SEARCH_LABEL}`}
      </div>
      <p className="mt-1">
        {withGroomer ? "Try No preferred groomer, " : ""}
        {waitlistOpen ? "join the waitlist and we'll be in touch if a spot opens up, or contact the salon." : "please contact the salon and we'll find you a time."}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {waitlistOpen && (
          <Button asChild className="bg-violet-700 hover:bg-violet-800">
            <a href="/waitlist">Join the waitlist</a>
          </Button>
        )}
        {phone && (
          <Button asChild variant="outline" className="gap-2 bg-card">
            <a href={`tel:${phone.replace(/\s+/g, "")}`}>
              <Phone className="h-4 w-4" />
              {phone}
            </a>
          </Button>
        )}
        {email && (
          <Button asChild variant="outline" className="gap-2 bg-card">
            <a href={`mailto:${email}`}>
              <Mail className="h-4 w-4" />
              {email}
            </a>
          </Button>
        )}
      </div>
    </div>
  );
}
