import { Award, Crown, Gem, Medal, Trophy, type LucideIcon } from "lucide-react";
import { groomCountLabel, MEMBER_TIER_LABEL, memberTierLadder, type MemberTier } from "@shared/memberTierCard";

/**
 * The member tier banner and ladder on a client's file (Andy, 01/12/2026,
 * modelled on an attendance-badge profile he liked). The rules (which tier,
 * the ladder's order) live in shared/memberTierCard.ts; this is the look.
 */

type TierLook = {
  /** The banner and medallion fill: a brushed-metal gradient. */
  metal: string;
  /** Text on the banner pill and the current medallion. */
  ink: string;
  /** The ring round the current medallion. */
  ring: string;
  icon: LucideIcon;
};

export const TIER_LOOK: Record<MemberTier, TierLook> = {
  bronze: {
    metal: "linear-gradient(120deg, #6b3f1d 0%, #b5763f 30%, #f1c79b 50%, #c08048 68%, #7a4822 100%)",
    ink: "#4a2a10",
    ring: "#d79a63",
    icon: Award,
  },
  silver: {
    metal: "linear-gradient(120deg, #6f7781 0%, #b9c0c8 30%, #f4f6f8 50%, #b3bac3 68%, #7b838d 100%)",
    ink: "#2f353c",
    ring: "#c3c9d0",
    icon: Medal,
  },
  gold: {
    metal: "linear-gradient(120deg, #7a560c 0%, #c99a25 30%, #f8e293 50%, #d4a52f 68%, #8a6311 100%)",
    ink: "#4d3604",
    ring: "#e2b84a",
    icon: Trophy,
  },
  platinum: {
    metal: "linear-gradient(120deg, #2f4a63 0%, #7f9fbd 30%, #e6f2fb 50%, #8eabc6 68%, #34506b 100%)",
    ink: "#142536",
    ring: "#93b3d1",
    icon: Crown,
  },
  diamond: {
    metal: "linear-gradient(120deg, #2e1f66 0%, #6a5ae0 30%, #d4ecff 50%, #7f6ff0 68%, #35247a 100%)",
    ink: "#1d1247",
    ring: "#a99cff",
    icon: Gem,
  },
};

/** Fine vertical brushing over the metal, as in the reference. */
const BRUSHED = "repeating-linear-gradient(90deg, rgba(255,255,255,0.07) 0 1px, rgba(0,0,0,0.04) 1px 3px)";

/**
 * The metal strip across the top of the client card. Placed flush with the
 * card's top edge by its parent; the big medal is a watermark on the right.
 */
export function MemberTierBanner({ tier, grooms }: { tier: MemberTier; grooms: number }) {
  const look = TIER_LOOK[tier];
  const Icon = look.icon;
  return (
    <div
      className="relative h-24 overflow-hidden"
      style={{ background: `${BRUSHED}, ${look.metal}` }}
      data-testid="member-tier-banner"
      data-tier={tier}
    >
      <Icon aria-hidden="true" className="absolute -right-4 -top-6 h-40 w-40 rotate-12 opacity-15" style={{ color: look.ink }} strokeWidth={1.25} />
      <div
        className="absolute right-4 top-4 inline-flex max-w-[calc(100%-2rem)] items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em] shadow-sm backdrop-blur-sm"
        style={{ color: look.ink, borderColor: "rgba(255,255,255,0.55)", background: "rgba(255,255,255,0.35)" }}
      >
        <Icon aria-hidden="true" className="h-3.5 w-3.5" />
        {/* Completed grooms with the salon, not the plan's allowance:
            "Silver member · 12 grooms" read as twelve a year (Lauren,
            08/12/2026, ticket 0149), so it says "with us". */}
        {MEMBER_TIER_LABEL[tier]} member · {groomCountLabel(grooms)} with us
      </div>
    </div>
  );
}

/** The client's tier as a small metal pill, for beside the name. */
export function MemberTierPill({ tier }: { tier: MemberTier }) {
  const look = TIER_LOOK[tier];
  const Icon = look.icon;
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold uppercase tracking-wider shadow-sm"
      style={{ background: `${BRUSHED}, ${look.metal}`, color: look.ink }}
    >
      <Icon aria-hidden="true" className="h-3.5 w-3.5" />
      {MEMBER_TIER_LABEL[tier]}
    </span>
  );
}

/**
 * Bronze to Diamond with the client's own tier lit. Tiers below it keep a
 * soft version of their metal; tiers above are plain grey. No locks and no
 * "N more for Gold": a tier is the membership they are on, not something
 * their visits earn (shared/memberTierCard.ts).
 */
export function MemberTierLadder({ tier }: { tier: MemberTier }) {
  return (
    <ol className="grid grid-cols-5 gap-2" aria-label="Membership tiers" data-testid="member-tier-ladder">
      {memberTierLadder(tier).map((step) => {
        const look = TIER_LOOK[step.tier];
        const Icon = look.icon;
        const current = step.state === "current";
        const above = step.state === "above";
        return (
          <li key={step.tier} className="flex flex-col items-center gap-1.5 text-center" aria-current={current ? "true" : undefined} data-state={step.state}>
            <div
              className={`flex items-center justify-center rounded-full transition-transform ${current ? "h-14 w-14 scale-105 shadow-md" : "h-11 w-11"} ${above ? "border border-dashed border-border bg-muted text-muted-foreground" : ""}`}
              style={above ? undefined : {
                background: `${BRUSHED}, ${look.metal}`,
                color: look.ink,
                opacity: current ? 1 : 0.55,
                boxShadow: current ? `0 0 0 3px var(--card), 0 0 0 5px ${look.ring}, 0 4px 12px rgba(15,23,42,0.18)` : undefined,
              }}
            >
              <Icon aria-hidden="true" className={current ? "h-6 w-6" : "h-5 w-5"} />
            </div>
            <span className={`text-xs ${current ? "font-bold text-foreground" : above ? "text-muted-foreground/70" : "font-medium text-muted-foreground"}`}>{step.label}</span>
          </li>
        );
      })}
    </ol>
  );
}
