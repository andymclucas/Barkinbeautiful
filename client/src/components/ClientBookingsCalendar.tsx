import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { Calendar as CalendarPicker } from "@/components/ui/calendar";
import { brisbaneDateKey } from "@shared/localDateTime";
import { todayDateKey } from "@shared/staffBlockouts";
import {
  bookingsByDay,
  dayKeyToLocalDate,
  localDateToDayKey,
  openingMonth,
  type CalendarBooking,
} from "@shared/bookingCalendarDays";

/**
 * The month beside a client's Bookings list — the split view.
 *
 * Andy, 09/12/2026: groomers should "see the calendar next to the
 * bookings that show the dates they are booked in a month view that has
 * the same layout as the normal calendar view in the appointments
 * section". So this is the same picker the Appointments rail uses
 * (CalendarSidebar), with the booked days filled in.
 *
 * Plain props, no tRPC: the page hands over the bookings it is already
 * showing, so the calendar can never disagree with the list beside it.
 * Choosing a booked day narrows the list to that day; choosing it again
 * clears it.
 */
export type ClientCalendarBooking = CalendarBooking & {
  petName?: string | null;
};

const BOOKED_CLASS =
  "[&>button]:bg-primary/15 [&>button]:font-semibold [&>button]:text-primary";

export function ClientBookingsCalendar({
  bookings,
  selectedDayKey,
  onSelectDay,
  todayKey = todayDateKey(),
}: {
  bookings: readonly ClientCalendarBooking[];
  selectedDayKey: string | null;
  onSelectDay: (dayKey: string | null) => void;
  /** Injected for tests; the salon's today otherwise. */
  todayKey?: string;
}) {
  const days = useMemo(
    () => bookingsByDay(bookings, brisbaneDateKey),
    [bookings]
  );
  const bookedDates = useMemo(
    () => [...days.keys()].map(dayKeyToLocalDate),
    [days]
  );

  // Opens on the first booking shown, and follows when the list changes
  // underneath (Upcoming to History, a payment filter), so the calendar
  // is never left on a month with nothing in it.
  const startMonth = openingMonth(bookings, brisbaneDateKey, todayKey);
  const [month, setMonth] = useState(() => dayKeyToLocalDate(startMonth));
  useEffect(() => {
    setMonth(dayKeyToLocalDate(startMonth));
  }, [startMonth]);

  const monthKey = localDateToDayKey(month).slice(0, 7);
  const inMonth = [...days.entries()]
    .filter(([key]) => key.startsWith(monthKey))
    .reduce((n, [, list]) => n + list.length, 0);
  const monthName = month.toLocaleDateString("en-AU", { month: "long" });

  return (
    <div
      data-testid="client-bookings-calendar"
      className="rounded-xl border bg-card p-2 shadow-sm"
    >
      <CalendarPicker
        mode="single"
        month={month}
        onMonthChange={setMonth}
        selected={
          selectedDayKey ? dayKeyToLocalDate(selectedDayKey) : undefined
        }
        onSelect={d => {
          if (!d) {
            onSelectDay(null);
            return;
          }
          const key = localDateToDayKey(d);
          // Only a booked day narrows the list; an empty one would just
          // show "nothing here".
          if (!days.has(key) || key === selectedDayKey) onSelectDay(null);
          else onSelectDay(key);
        }}
        className="mx-auto w-fit p-0"
        style={{ "--cell-size": "34px" } as CSSProperties}
        modifiers={{ booked: bookedDates }}
        modifiersClassNames={{ booked: BOOKED_CLASS }}
      />
      <p className="mt-1 px-1 pb-0.5 text-center text-[11px] text-muted-foreground">
        {inMonth === 0
          ? `No bookings in ${monthName}`
          : `${inMonth} booking${inMonth === 1 ? "" : "s"} in ${monthName}`}
        {selectedDayKey && (
          <>
            {" · "}
            <button
              type="button"
              className="font-medium text-primary hover:underline"
              onClick={() => onSelectDay(null)}
            >
              Show all
            </button>
          </>
        )}
      </p>
    </div>
  );
}
