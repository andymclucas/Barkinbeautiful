import { useEffect, useRef } from "react";
import { Toaster as Sonner, toast, useSonner, type ToasterProps } from "sonner";

import { useTheme } from "@/contexts/ThemeContext";
import { toastHardLimitMs } from "@shared/toastLifetime";

/**
 * Removes every notice once its hard limit passes, even while the pointer
 * is resting on it and sonner has paused its own countdown. The rule and
 * the reason are in shared/toastLifetime.ts (fix desk 0152).
 */
function useToastHardLimit() {
  const { toasts } = useSonner();
  const timers = useRef(
    new Map<
      string | number,
      { key: string; timer: ReturnType<typeof setTimeout> }
    >()
  );

  useEffect(() => {
    const live = new Set(toasts.map(t => t.id));
    for (const t of toasts) {
      const limit = toastHardLimitMs(t);
      // A loading notice that resolves keeps its id but changes type, so
      // the key restarts the clock for the finished notice.
      const key = `${t.type ?? ""}|${limit ?? "none"}`;
      const existing = timers.current.get(t.id);
      if (existing?.key === key) continue;
      if (existing) clearTimeout(existing.timer);
      if (limit === null) {
        timers.current.delete(t.id);
        continue;
      }
      const id = t.id;
      timers.current.set(id, {
        key,
        timer: setTimeout(() => {
          timers.current.delete(id);
          toast.dismiss(id);
        }, limit),
      });
    }
    for (const [id, entry] of Array.from(timers.current.entries())) {
      if (!live.has(id)) {
        clearTimeout(entry.timer);
        timers.current.delete(id);
      }
    }
  }, [toasts]);

  useEffect(() => {
    const all = timers.current;
    return () => {
      for (const entry of Array.from(all.values())) clearTimeout(entry.timer);
      all.clear();
    };
  }, []);
}

/**
 * Toasts, themed from our own context.
 *
 * This used to pull useTheme from `next-themes`, which the app does not use -
 * so it always read "system" and toasts stayed light while the rest of the
 * platform went dark. Passing the RESOLVED theme (never "system") means
 * sonner does not have to guess either.
 *
 * The --normal-* variables already point at our popover tokens, so the
 * colours follow the .dark block without anything further here.
 */
const Toaster = ({ ...props }: ToasterProps) => {
  const { resolvedTheme } = useTheme();
  useToastHardLimit();

  return (
    <Sonner
      theme={resolvedTheme}
      className="toaster group"
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
        } as React.CSSProperties
      }
      {...props}
    />
  );
};

export { Toaster };
