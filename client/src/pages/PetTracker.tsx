import { useEffect, useState } from "react";
import { trpc } from "@/lib/trpc";
import { useParams } from "wouter";
import { Dog, Phone, CheckCircle2, Circle, Clock } from "lucide-react";
import { getActiveTimeZone } from "@/lib/timezone";
import { clientFacingStage, stepStatus, stageIcon, stageColourFor, GROOMING_STEPS } from "@shared/groomingStage";
import { GROOMIGO_WEBSITE_URL } from "@shared/const";
import { trackerReadyEstimate } from "@shared/trackerReadyEstimate";

export default function PetTracker() {
  const params = useParams<{ token: string }>();
  const { data, isLoading, error } = trpc.tracker.getByToken.useQuery(
    { token: params.token ?? "" },
    { enabled: !!params.token, refetchInterval: 30000 }
  );
  // The countdown moves on its own clock; the data refresh alone would
  // leave it frozen while nothing on the server changes.
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);

  if (isLoading) return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-b from-slate-50 to-white">
      <div className="text-center space-y-3">
        <div className="text-4xl animate-bounce">🐾</div>
        <p className="text-muted-foreground">Loading tracker...</p>
      </div>
    </div>
  );

  if (!data || error) return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-b from-slate-50 to-white px-4">
      <div className="text-center space-y-3 max-w-sm">
        <div className="text-5xl">🐕</div>
        <h2 className="text-xl font-bold font-display">Tracker Not Found</h2>
        <p className="text-muted-foreground text-sm">This link may have expired or is invalid. Please contact the salon directly.</p>
      </div>
    </div>
  );

  // Shared with the client portal, and covering all twelve workflow
  // states. The table here only mapped six, so a dog under the dryer was
  // shown to its owner as "Appointment Booked".
  const stage = clientFacingStage(data.workflowState);
  const stageColour = stageColourFor(stage);
  const isReady = data.workflowState === "ready";
  const isComplete = data.workflowState === "complete";

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 to-white">
      {/* Header */}
      <div className="bg-card border-b px-4 py-4 flex items-center justify-between max-w-lg mx-auto">
        <div className="flex items-center gap-2">
          <Dog className="h-5 w-5 text-primary" />
          <span className="font-bold font-display text-primary">{data.tenantName}</span>
        </div>
        {data.tenantPhone && (
          <a href={`tel:${data.tenantPhone}`} className="flex items-center gap-1 text-sm text-muted-foreground hover:text-primary transition-colors">
            <Phone className="h-4 w-4" />
            {data.tenantPhone}
          </a>
        )}
      </div>

      <div className="max-w-lg mx-auto px-4 py-8 space-y-8">
        {/* Pet info */}
        <div className="text-center space-y-2">
          <div className={`text-6xl transition-all duration-500 ${isReady ? "animate-bounce" : ""}`}>
            {stage.onBar ? stageIcon(stage) : "ℹ️"}
          </div>
          <h1 className="text-2xl font-bold font-display">
            {data.petName} is {isReady ? "ready!" : isComplete ? "all done!" : "in the salon"}
          </h1>
          <p className="text-muted-foreground text-sm">
            Hi {data.clientFirstName}! Here's a live update on {data.petName}'s grooming session.
          </p>
        </div>

        {/* Current stage highlight, in that stage's own colour. The
            emerald special-case for `ready` is gone: emerald IS the ready
            colour on the board, so it now comes from the same place as
            the other five instead of being hardcoded here. */}
        <div
          className="rounded-2xl p-5 text-center border-2"
          style={{ backgroundColor: `${stageColour}14`, borderColor: `${stageColour}55` }}
        >
          <p className="text-lg font-bold font-display" style={{ color: stageColour }}>
            {stage.label}
          </p>
          <p className="text-sm text-muted-foreground mt-1">{stage.description}</p>
          {/* Ticket 0115: about 45 minutes to go once grooming starts;
              a pickup time staff typed in still wins. */}
          {(() => {
            const estimate = trackerReadyEstimate({
              workflowState: data.workflowState,
              estimatedPickupAt: data.estimatedPickupAt,
              groomingStartedAt: data.groomingStartedAt,
              stageStartedAt: data.stageStartedAt,
              now,
            });
            if (!estimate) return null;
            const clock = (at: Date) => at.toLocaleTimeString("en-AU", { timeZone: getActiveTimeZone(), hour: "numeric", minute: "2-digit" });
            return (
              <div className="mt-3 flex items-center justify-center gap-2 text-sm" data-testid="ready-estimate">
                <Clock className="h-4 w-4 text-muted-foreground" />
                <span className="text-muted-foreground">
                  {estimate.kind === "set" && <>Est. pickup: <strong className="text-foreground">{clock(estimate.at)}</strong></>}
                  {estimate.kind === "grooming" && <>Ready in about <strong className="text-foreground">{estimate.minutesLeft} minutes</strong> (around {clock(estimate.at)})</>}
                  {estimate.kind === "nearly-done" && <strong className="text-foreground">Nearly done</strong>}
                </span>
              </div>
            );
          })()}
        </div>

        {/* Progress steps */}
        <div className="space-y-3">
          {GROOMING_STEPS.map((step, idx) => {
            // "done" means finished, not merely behind us — see
            // stepStatus in shared/groomingStage.ts.
            const status = stepStatus(stage, idx);
            const done = status === "done";
            const active = status === "current";
            return (
              // Each row wears its stage's colour from the staff board, so
              // this list and the salon's own screens agree at a glance.
              <div
                key={step.key}
                className={`flex items-center gap-3 p-3 rounded-xl transition-all ${active ? "border" : done ? "" : "opacity-40"}`}
                style={active ? { backgroundColor: `${step.colour}14`, borderColor: `${step.colour}55` } : undefined}
              >
                <div className="flex-shrink-0">
                  {done ? (
                    <CheckCircle2 className="h-5 w-5" style={{ color: step.colour }} />
                  ) : active ? (
                    <div
                      className="h-5 w-5 rounded-full border-2 flex items-center justify-center"
                      style={{ borderColor: step.colour, backgroundColor: `${step.colour}33` }}
                    >
                      <div className="h-2 w-2 rounded-full animate-pulse" style={{ backgroundColor: step.colour }} />
                    </div>
                  ) : (
                    <Circle className="h-5 w-5 text-muted-foreground/40" />
                  )}
                </div>
                <div>
                  <p
                    className={`text-sm font-medium ${active ? "font-semibold" : done ? "text-foreground" : "text-muted-foreground"}`}
                    style={active ? { color: step.colour } : undefined}
                  >
                    {step.label}
                  </p>
                </div>
                {active && (
                  <div className="ml-auto">
                    <span
                      className="text-xs rounded-full px-2 py-0.5 font-semibold text-white"
                      style={{ backgroundColor: step.colour }}
                    >
                      Now
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Appointment details */}
        <div className="bg-muted/50 rounded-xl p-4 space-y-2 text-sm">
          <div className="flex justify-between">
            <span className="text-muted-foreground">Pet</span>
            <span className="font-medium">{data.petName} ({data.petBreed})</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Service</span>
            <span className="font-medium capitalize">{data.serviceType?.replace("_", " ")}</span>
          </div>
          {data.staffName && (
            <div className="flex justify-between">
              <span className="text-muted-foreground">Groomer</span>
              <span className="font-medium">{data.staffName}</span>
            </div>
          )}
          <div className="flex justify-between">
            <span className="text-muted-foreground">Booked</span>
            <span className="font-medium">
              {new Date(data.scheduledStart).toLocaleTimeString("en-AU", { timeZone: getActiveTimeZone(), hour: "2-digit", minute: "2-digit" })}
            </span>
          </div>
        </div>

        <p className="text-center text-xs text-muted-foreground">
          This page updates automatically every 30 seconds. Powered by{" "}
          <a href={GROOMIGO_WEBSITE_URL} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-foreground">Groomigo</a>.
        </p>
      </div>
    </div>
  );
}
