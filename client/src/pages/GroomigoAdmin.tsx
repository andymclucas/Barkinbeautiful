import { GroomigoConsoleShell } from "@/components/GroomigoConsoleShell";
import { GroomigoDashboard } from "@/components/GroomigoDashboard";

/**
 * The Groomigo admin home screen: the dashboard. Andy, 07/12/2026: "Have
 * the home page as the dashboard, and all salons under the salons tab."
 */
export default function GroomigoAdmin() {
  return (
    <GroomigoConsoleShell title="Dashboard">
      {(signedIn) => (
        <>
          <div>
            <h1 className="text-[clamp(28px,4vw,40px)]">Groomigo, <span className="gs-teal">at a glance.</span></h1>
            <p className="mt-2 text-sm text-muted-foreground">How the salons on Groomigo are doing. Every salon is under the Salons tab.</p>
          </div>
          <GroomigoDashboard signedIn={signedIn} />
        </>
      )}
    </GroomigoConsoleShell>
  );
}
