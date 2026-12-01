import { ArrowLeft, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";

const headerButton = "border-white/30 bg-white/10 text-primary-foreground hover:bg-white/20";

/**
 * The buttons in the portal's header.
 *
 * A staff preview (`/portal/preview/:clientId`) has no client session, so
 * Messages and Sign out mean nothing there. It gets "Back to client"
 * instead: on a phone or iPad running Groomigo from the Home Screen there is
 * no browser back button, and staff had to close the app to get out of a
 * preview (ticket 0121, 01/12/2026).
 */
export function PortalHeaderActions({
  previewClientId,
  hasToken,
  signingOut,
  onOpenMessages,
  onSignOut,
  onBackToClient,
}: {
  /** Set only on a staff preview. */
  previewClientId: number | null;
  /** Opened from an access-token link: no account session to sign out of. */
  hasToken: boolean;
  signingOut: boolean;
  onOpenMessages: () => void;
  onSignOut: () => void;
  onBackToClient: (clientId: number) => void;
}) {
  if (previewClientId) {
    return (
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" className={`gap-2 ${headerButton}`} onClick={() => onBackToClient(previewClientId)}>
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to client
        </Button>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" className={`gap-2 ${headerButton}`} onClick={onOpenMessages}>
        <MessageCircle className="h-4 w-4" aria-hidden="true" />
        Messages
      </Button>
      {!hasToken && (
        <Button variant="outline" className={headerButton} disabled={signingOut} onClick={onSignOut}>
          {signingOut ? "Signing out…" : "Sign out"}
        </Button>
      )}
    </div>
  );
}
