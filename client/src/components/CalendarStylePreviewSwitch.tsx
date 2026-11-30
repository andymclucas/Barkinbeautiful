import { useCalendarStyle, type CalendarStyle } from "@/lib/calendarStyle";

/** PREVIEW ONLY (30/11/2026): flips the calendar between today's look and candidates A and B. Removed before merge. */
export function CalendarStylePreviewSwitch() {
  const [style, setStyle] = useCalendarStyle();
  const options: Array<{ id: CalendarStyle; label: string }> = [
    { id: "classic", label: "Now" },
    { id: "a", label: "A · clean cards" },
    { id: "b", label: "B · soft tinted" },
  ];
  return (
    <div className="fixed bottom-4 left-1/2 z-[80] flex -translate-x-1/2 gap-1 rounded-full border bg-card p-1 text-xs shadow-lg">
      {options.map((o) => (
        <button key={o.id} type="button" onClick={() => setStyle(o.id)}
          className={`rounded-full px-3 py-1.5 font-medium ${style === o.id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
