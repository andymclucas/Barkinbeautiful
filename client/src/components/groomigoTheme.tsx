import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

/**
 * Light or dark for Groomigo's own pages: sign-in, sign-up, setup and the
 * admin console. Andy, 07/12/2026: "a light mode version as well for
 * people that may not want the black". Dark is Groomigo's look and the
 * default; the choice is remembered on this device. The colours are in
 * index.css under .groomigo-site[data-gs-theme="light"].
 */
export type GroomigoTheme = "dark" | "light";

const KEY = "groomigo-theme";
const EVENT = "groomigo-theme-change";

function read(): GroomigoTheme {
  try { return localStorage.getItem(KEY) === "light" ? "light" : "dark"; } catch { return "dark"; }
}

/** The current theme, kept in step across every Groomigo frame on the page. */
export function useGroomigoTheme(): [GroomigoTheme, (next: GroomigoTheme) => void] {
  const [theme, setTheme] = useState<GroomigoTheme>(read);
  useEffect(() => {
    const sync = () => setTheme(read());
    window.addEventListener(EVENT, sync);
    window.addEventListener("storage", sync);
    return () => { window.removeEventListener(EVENT, sync); window.removeEventListener("storage", sync); };
  }, []);
  const choose = (next: GroomigoTheme) => {
    try { localStorage.setItem(KEY, next); } catch { /* still switches for this visit */ }
    setTheme(next);
    window.dispatchEvent(new Event(EVENT));
  };
  return [theme, choose];
}

/** The sun / moon button that switches it. */
export function GroomigoThemeToggle({ className = "" }: { className?: string }) {
  const [theme, choose] = useGroomigoTheme();
  const light = theme === "light";
  return (
    <button
      type="button"
      onClick={() => choose(light ? "dark" : "light")}
      aria-label={light ? "Switch to dark mode" : "Switch to light mode"}
      title={light ? "Dark mode" : "Light mode"}
      className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--gs-line)] text-[var(--gs-ink-2)] transition-colors hover:text-foreground ${className}`}
    >
      {light ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
    </button>
  );
}
