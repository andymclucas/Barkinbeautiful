import { useEffect, useState } from "react";

/**
 * PREVIEW ONLY (Andy, 30/11/2026: "Give me a preview of both before
 * merging"). Two candidate looks for the calendar day view, switched in
 * the browser, so the real calendar can be compared. "a" = clean white
 * cards with a service-colour dot; "b" = soft tinted blocks and a
 * capacity bar. The losing look and this switch are removed before merge.
 */
export type CalendarStyle = "classic" | "a" | "b";
const KEY = "gm.calendarStylePreview";

export function readCalendarStyle(): CalendarStyle {
  try {
    const v = window.localStorage.getItem(KEY);
    return v === "a" || v === "b" ? v : "classic";
  } catch {
    return "classic";
  }
}

export function useCalendarStyle(): [CalendarStyle, (s: CalendarStyle) => void] {
  const [style, setStyle] = useState<CalendarStyle>(() => readCalendarStyle());
  useEffect(() => {
    const onChange = () => setStyle(readCalendarStyle());
    window.addEventListener("gm-calendar-style", onChange);
    return () => window.removeEventListener("gm-calendar-style", onChange);
  }, []);
  const set = (s: CalendarStyle) => {
    try { window.localStorage.setItem(KEY, s); } catch { /* preview only */ }
    window.dispatchEvent(new Event("gm-calendar-style"));
  };
  return [style, set];
}
