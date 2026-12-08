import { useEffect, type ReactNode } from "react";
import { GroomigoLogo } from "@/components/GroomigoLogo";
import { GroomigoThemeToggle, useGroomigoTheme } from "@/components/groomigoTheme";

const POPPINS_HREF = "https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700&display=swap";

/**
 * Loads Poppins for these pages only. The marketing site is set in it; the
 * staff app is not, so every other page is spared the download.
 */
export function usePoppins() {
  useEffect(() => {
    if (document.querySelector(`link[href="${POPPINS_HREF}"]`)) return;
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = POPPINS_HREF;
    document.head.appendChild(link);
  }, []);
}

/**
 * Groomigo's own pages, before there is a salon to brand them: sign-up
 * and the /welcome steps after it.
 *
 * Andy, 01/12/2026: "The first screen when registering for Groomigo needs
 * to look like this....same colours and big, bold fonts to match" — this
 * is groomigo.com.au, so somebody pressing "Start free trial" there lands
 * on the same black, teal and Poppins rather than a different product.
 * Colours come from `.groomigo-site` in index.css, copied from
 * website/assets/site.css; the glow and grid are the site's hero.
 */
export function GroomigoAuthShell({
  children, footer, wide, hero,
}: {
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
  /** A big headline above the card, the way the site's hero opens. */
  hero?: { title: ReactNode; lead?: ReactNode };
}) {
  usePoppins();
  const [theme] = useGroomigoTheme();
  const light = theme === "light";
  return (
    <div className="groomigo-site relative isolate min-h-dvh overflow-hidden" data-gs-theme={theme}>
      <GroomigoThemeToggle className="absolute right-4 top-4 z-10" />
      {/* The site's hero glow. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-[-30%] -z-10 h-[900px] w-[1200px] -translate-x-1/2"
        style={{ background: light
          ? "radial-gradient(closest-side, rgba(232,116,63,.16), rgba(31,227,223,.06) 55%, transparent 75%)"
          : "radial-gradient(closest-side, rgba(31,227,223,.16), rgba(31,227,223,.04) 55%, transparent 75%)" }}
      />
      {/* And its faint grid, fading out from the top. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 opacity-50"
        style={{
          backgroundImage: light
            ? "linear-gradient(rgba(21,25,27,.05) 1px, transparent 1px), linear-gradient(90deg, rgba(21,25,27,.05) 1px, transparent 1px)"
            : "linear-gradient(rgba(255,255,255,.035) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.035) 1px, transparent 1px)",
          backgroundSize: "56px 56px",
          WebkitMaskImage: "radial-gradient(70% 60% at 50% 30%, #000 30%, transparent 80%)",
          maskImage: "radial-gradient(70% 60% at 50% 30%, #000 30%, transparent 80%)",
        }}
      />
      <div className={`relative mx-auto flex min-h-dvh flex-col px-4 py-8 sm:py-12 ${wide ? "max-w-xl" : "max-w-lg"}`}>
        <a href="https://groomigo.com.au/" className="mx-auto mb-8 block" aria-label="Groomigo home">
          <GroomigoLogo tone={light ? "on-light" : "on-dark"} height={hero ? 72 : 88} />
        </a>
        {hero && (
          <div className="mb-8 text-center">
            <h1 className="text-[clamp(34px,7vw,52px)]">{hero.title}</h1>
            {hero.lead && <p className="mx-auto mt-4 max-w-[46ch] text-[17px] leading-relaxed text-[#b9c4c8]">{hero.lead}</p>}
          </div>
        )}
        <div
          className="rounded-[18px] p-6 sm:p-8"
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

/** Fields on these pages: the site's dark inputs with its thin edge. */
export const AUTH_FIELD_STYLE: React.CSSProperties = {
  background: "#10161a",
  border: "1px solid var(--auth-field-border)",
  color: "#ffffff",
};
