import { useEffect, type ReactNode } from "react";
import { useLocation } from "wouter";
import { LogOut } from "lucide-react";
import { GroomigoThemeToggle, useGroomigoTheme } from "@/components/groomigoTheme";
import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { GroomigoLogo } from "@/components/GroomigoLogo";
import { usePoppins } from "@/components/GroomigoAuthShell";
import { GROOMIGO_PLATFORM_DOMAIN, platformStaffBase } from "@shared/salonHosts";

/**
 * The frame of Groomigo's admin console: the salons list, one salon's
 * page, and payments.
 *
 * Its own console, not a salon page (Andy, 07/12/2026): no salon sidebar,
 * no Barkin' Beautiful branding, Groomigo's black-and-teal look, and only
 * on app.groomigo.com.au. The server checks the operator on every call;
 * this frame only decides what to draw.
 */
const TABS = [
  { label: "Dashboard", path: "/groomigo-admin" },
  { label: "Salons", path: "/groomigo-admin/salons" },
  { label: "Payments", path: "/groomigo-admin/payments" },
];

export function GroomigoConsoleShell({ title, children }: { title: string; children: (signedIn: boolean) => ReactNode }) {
  usePoppins();
  const [theme] = useGroomigoTheme();
  const { user, loading, logout } = useAuth();
  const [location, navigate] = useLocation();
  useEffect(() => { document.title = `${title} — Groomigo admin`; }, [title]);

  // Purely Groomigo's (Andy, 07/12/2026: "it shouldn't be housed on the
  // Barkin' Beautiful domain"). The server already redirects a direct
  // load; this catches anything that reaches the page another way.
  const onSalonHost = typeof window !== "undefined" && window.location.hostname.endsWith("barkinbeautiful.com.au");
  useEffect(() => {
    if (onSalonHost) window.location.replace(`${platformStaffBase(GROOMIGO_PLATFORM_DOMAIN)}${window.location.pathname}`);
  }, [onSalonHost]);
  useEffect(() => {
    if (!loading && !user && !onSalonHost) window.location.href = "/login";
  }, [loading, user, onSalonHost]);

  const signedIn = Boolean(user) && !onSalonHost;
  const activeTab = location.startsWith("/groomigo-admin/payments") ? TABS[2].path
    : location.startsWith("/groomigo-admin/salon") ? TABS[1].path
    : TABS[0].path;

  return (
    <div className="groomigo-site min-h-dvh" data-gs-theme={theme}>
      <header className="sticky top-0 z-20 border-b border-[var(--gs-line)] bg-[var(--gs-header)] backdrop-blur">
        {/*
          On a phone the tabs take a row of their own under the logo and the
          buttons. Squeezed onto one line they ran under the theme button on
          anything narrower than about 400px (Andy, 11/12/2026). From sm up
          it is one row: logo, tabs, then the buttons on the right.
        */}
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-2 gap-y-2 px-3 py-2.5 sm:flex-nowrap sm:gap-4 sm:px-6 sm:py-3">
          <button type="button" onClick={() => navigate("/groomigo-admin")} className="flex shrink-0 items-center gap-2 sm:gap-3" aria-label="Dashboard">
            <GroomigoLogo tone={theme === "light" ? "on-light" : "on-dark"} height={36} />
            <span className="hidden rounded-full sm:inline border border-[var(--gs-teal)]/40 bg-[var(--gs-teal)]/10 px-2.5 py-0.5 text-xs font-semibold text-[var(--gs-accent-ink)]">Admin</span>
          </button>
          <nav className="order-last grid w-full grid-cols-3 gap-1 sm:order-none sm:flex sm:w-auto sm:flex-1 sm:pl-1">
            {TABS.map((t) => (
              <button
                key={t.path}
                type="button"
                onClick={() => navigate(t.path)}
                aria-current={activeTab === t.path ? "page" : undefined}
                className={`rounded-lg px-2.5 py-2 text-center text-sm transition-colors sm:px-3 sm:py-1.5 ${activeTab === t.path ? "bg-[var(--gs-teal)]/15 text-[var(--gs-accent-ink)]" : "text-[var(--gs-ink-2)] hover:text-foreground"}`}
              >
                {t.label}
              </button>
            ))}
          </nav>
          <div className="flex shrink-0 items-center gap-3 text-sm text-[var(--gs-ink-2)]">
            <span className="hidden md:inline">{user?.email}</span>
            <GroomigoThemeToggle />
            <Button variant="outline" size="sm" onClick={() => logout()} aria-label="Sign out"><LogOut className="h-4 w-4 sm:mr-1.5" /><span className="hidden sm:inline">Sign out</span></Button>
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-7xl space-y-5 px-4 py-6 sm:px-6 sm:py-8">{children(signedIn)}</div>
    </div>
  );
}

/** Badge tints for the console's black background. */
export const STATE_STYLE: Record<string, string> = {
  home: "bg-[var(--gs-teal)]/15 text-[var(--gs-accent-ink)]",
  suspended: "bg-red-500/15 text-red-300",
  paused: "bg-orange-500/15 text-orange-300",
  free: "bg-violet-500/15 text-violet-300",
  trial: "bg-sky-500/15 text-sky-300",
  trial_ended: "bg-amber-500/15 text-amber-300",
  paying: "bg-emerald-500/15 text-emerald-300",
  past_due: "bg-amber-500/15 text-amber-300",
  cancelled: "bg-white/10 text-[var(--gs-ink-3)]",
};
export const STATE_LABEL: Record<string, string> = {
  home: "Home salon", suspended: "Switched off", paused: "Paused", free: "Free", trial: "Trial", trial_ended: "Trial over",
  paying: "Paying", past_due: "Overdue", cancelled: "Cancelled",
};

export const dateOnly = (d: string | Date | null | undefined) =>
  d ? new Date(d).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" }) : "—";

/** Founder Salon: signed up before 1 July 2027 (shared/groomigoAdmin.ts). */
export function FounderBadge() {
  return (
    <span
      title="Signed up before 1 July 2027"
      className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-amber-400/40 bg-amber-400/10 px-2 py-0.5 text-[11px] font-semibold text-amber-300"
    >
      ★ Founder Salon
    </span>
  );
}

type Setup = { done: number; total: number; finished: boolean; steps: { step: string; label: string; done: boolean; missing: string[] }[] };

/**
 * Which setup steps a salon left unfinished (shared/salonOnboarding.ts,
 * onboardingProgress). Andy, 07/12/2026: "Show what steps were unfinished
 * when setting up a subscription salon in the card of the salon."
 * Compact for the salon list; `full` is the checklist on the salon page.
 */
export function SetupProgress({ setup, full = false }: { setup: Setup; full?: boolean }) {
  if (setup.finished && !full) return null;
  const todo = setup.steps.filter((s) => !s.done);
  if (!full) {
    return (
      <div className="mt-1 text-xs text-amber-300">
        Setup {setup.done} of {setup.total} · still to do: {todo.map((s) => `${s.label}${s.missing.length ? ` (${s.missing.join(", ")})` : ""}`).join("; ")}
      </div>
    );
  }
  return (
    <ol className="space-y-1.5">
      {setup.steps.map((s, i) => (
        <li key={s.step} className="flex items-start gap-2 text-sm">
          <span className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold ${s.done ? "bg-[var(--gs-teal)] text-black" : "border border-amber-400/60 text-amber-300"}`}>
            {s.done ? "✓" : i + 1}
          </span>
          <span>
            <span className={s.done ? "text-muted-foreground" : ""}>{s.label}</span>
            {!s.done && <span className="block text-xs text-amber-300">{s.missing.length ? `Missing ${s.missing.join(", ")}` : "Not answered yet"}</span>}
            {s.done && s.missing.length > 0 && <span className="block text-xs text-muted-foreground">Saved; still blank: {s.missing.join(", ")}</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}
