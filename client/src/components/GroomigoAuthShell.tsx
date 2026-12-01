import type { ReactNode } from "react";
import { GroomigoLogo } from "@/components/GroomigoLogo";
import { GROOMIGO_TAGLINE } from "@shared/salonTitle";

/**
 * Groomigo's own pages, before there is a salon to brand them: sign-up
 * and the /welcome steps after it. Dressed as the sign-in page (Andy,
 * 01/12/2026: "keep this page branded the same as all other Groomigo
 * pages") — the tinted gradient, the grid, the centred logo and tagline,
 * and the content in the same white card. All of it reads the --auth-*
 * tokens, so a change to the sign-in look carries here too.
 */
export function GroomigoAuthShell({ children, footer, wide }: { children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  return (
    <div className="relative min-h-dvh overflow-hidden" style={{ background: "var(--auth-page-gradient)" }}>
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.055]"
        style={{
          backgroundImage: "linear-gradient(var(--auth-grid-line) 1px, transparent 1px), linear-gradient(90deg, var(--auth-grid-line) 1px, transparent 1px)",
          backgroundSize: "60px 60px",
        }}
      />
      <div className={`relative z-10 mx-auto flex min-h-dvh flex-col px-4 py-10 ${wide ? "max-w-xl" : "max-w-md"}`}>
        <div className="mb-8 text-center">
          <GroomigoLogo height={wide ? 96 : 132} className="mx-auto" />
          <p className="mt-3 text-sm italic" style={{ color: "var(--auth-text-faint)" }}>
            {GROOMIGO_TAGLINE}
          </p>
        </div>
        <div
          className="rounded-2xl p-6 sm:p-8"
          style={{ background: "var(--auth-card-bg)", border: "1px solid var(--auth-card-border)", boxShadow: "var(--auth-card-shadow)" }}
        >
          {children}
        </div>
        {footer && (
          <div className="mt-auto pt-10 text-center text-xs" style={{ color: "var(--auth-text-muted)" }}>
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

/** The sign-in page's fields: white, with its thin border, not the app's tinted ones. */
export const AUTH_FIELD_STYLE: React.CSSProperties = {
  background: "var(--auth-card-bg)",
  border: "1px solid var(--auth-field-border)",
};
